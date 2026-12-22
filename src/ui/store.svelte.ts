// Application state: the open plan, where it is saved, undo/redo and autosave.

import type { AppData, Employee, MonthKey, Wish } from "../domain/types";
import { checkMonth, type CheckResult } from "../domain/checker";
import type { Suggestion } from "../domain/scheduler";
import { defaultCostData, normalizeCostData, type CostData } from "../domain/costs";
import { newVaultKey, seal, unlock, WrongPasswordError, type VaultKey } from "../storage/vault";
import { emptyAppData, newEmployee, newId } from "../domain/defaults";
import { serialize, parse } from "../storage/format";
import { saveLocal, writeHandle } from "../storage/fileStore";
import { addMonths, daysOfMonth, monthOf } from "../domain/time";

export type Mode = "none" | "file" | "local" | "demo";
export type SaveState = "idle" | "saving" | "saved" | "error";
export type Tab = "plan" | "costs" | "settings";

const UNDO_LIMIT = 100;

function todayMonth(): MonthKey {
  const now = new Date();
  return monthOf(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`);
}

class AppStore {
  data = $state<AppData>(emptyAppData());
  mode = $state<Mode>("none");
  fileName = $state("");
  saveState = $state<SaveState>("idle");
  savedAt = $state<Date | null>(null);
  saveError = $state("");
  tab = $state<Tab>("plan");
  /** Where "Zurück" in the settings leads. */
  settingsReturn = $state<"plan" | "costs">("plan");
  /** Section of the settings to scroll to when they open (element id), e.g. "regeln". */
  settingsSection = $state<string | null>(null);
  /** Decrypted salaries while the cost view is unlocked; null = locked or not set up. */
  costs = $state.raw<CostData | null>(null);
  /** Person shown in the top of the side panel; null = it shows the check results. */
  selected = $state<string | null>(null);
  /** Counts opened plans, so the chat can start over for a new plan. */
  generation = $state(0);
  /** Open edit dialogs (rendered by App). */
  employeeDraft = $state.raw<{ employee: Employee; isNew: boolean } | null>(null);
  wishDraft = $state.raw<{ wish: Wish; isNew: boolean } | null>(null);
  /** Suggested fix for the current errors; dropped as soon as the plan changes. */
  suggestion = $state.raw<Suggestion | null>(null);
  /** Default: plan next month. */
  month = $state<MonthKey>(addMonths(todayMonth(), 1));
  canUndo = $state(false);
  canRedo = $state(false);
  notice = $state<{ text: string; kind: "info" | "error" | "success" } | null>(null);
  busy = $state("");

  /** Plain (non-reactive) copy for fast computations. */
  plain = $derived($state.snapshot(this.data) as AppData);
  check: CheckResult = $derived(checkMonth(this.plain, this.month));
  /** Employees shown in the plan: active ones plus anyone with shifts this month. */
  visibleEmployees: Employee[] = $derived.by(() => {
    const withShifts = new Set((this.plain.months[this.month]?.assignments ?? []).map((a) => a.employeeId));
    return this.plain.employees.filter((e) => e.active || withShifts.has(e.id));
  });
  monthClosed = $derived(this.plain.months[this.month]?.closed === true);

  #handle: FileSystemFileHandle | null = null;
  #undo: string[] = [];
  #redo: string[] = [];
  #saveTimer: ReturnType<typeof setTimeout> | null = null;
  #noticeTimer: ReturnType<typeof setTimeout> | null = null;
  #vaultKey: VaultKey | null = null;
  /** Encryptions run one after another, so the newest salaries are always written last. */
  #vaultQueue: Promise<void> = Promise.resolve();

  /** `demoCosts`: the example salaries of a demo (demos need no password and save nothing). */
  open(data: AppData, mode: Mode, handle: FileSystemFileHandle | null = null, fileName = "", demoCosts: CostData | null = null) {
    this.data = data;
    this.mode = mode;
    this.generation++;
    this.#handle = handle;
    this.fileName = fileName;
    this.#undo = [];
    this.#redo = [];
    this.canUndo = false;
    this.canRedo = false;
    this.saveState = mode === "file" ? "saved" : "idle";
    this.savedAt = mode === "file" ? new Date() : null;
    this.tab = "plan";
    this.selected = null;
    this.employeeDraft = null;
    this.wishDraft = null;
    this.suggestion = null;
    this.#vaultKey = null;
    this.costs = mode === "demo" ? demoCosts : null;
  }

  close() {
    this.mode = "none";
    this.generation++;
    this.month = addMonths(todayMonth(), 1); // the next file or demo starts in the usual month again
    this.costs = null;
    this.#vaultKey = null;
    this.#handle = null;
    this.fileName = "";
    this.data = emptyAppData();
  }

  /** Every change goes through here: it records undo and triggers autosave. */
  update(change: (data: AppData) => void) {
    this.#undo.push(serialize(this.plain));
    if (this.#undo.length > UNDO_LIMIT) this.#undo.shift();
    this.#redo = [];
    change(this.data);
    this.#changed();
  }

  undo() {
    const previous = this.#undo.pop();
    if (!previous) return;
    this.#redo.push(serialize(this.plain));
    this.#restore(previous);
  }

  redo() {
    const next = this.#redo.pop();
    if (!next) return;
    this.#undo.push(serialize(this.plain));
    this.#restore(next);
  }

  /** Undo/redo never touch the salaries: they are saved separately and stay as they are. */
  #restore(snapshot: string) {
    const vault = this.plain.costVault;
    this.data = parse(snapshot);
    this.data.costVault = vault;
    this.#changed();
  }

  #changed() {
    this.suggestion = null;
    this.canUndo = this.#undo.length > 0;
    this.canRedo = this.#redo.length > 0;
    if (this.mode === "file") {
      this.saveState = "saving";
      if (this.#saveTimer) clearTimeout(this.#saveTimer);
      this.#saveTimer = setTimeout(() => void this.save(), 400);
    } else if (this.mode === "local") {
      try {
        saveLocal(this.plain);
        this.savedAt = new Date();
        this.saveState = "saved";
      } catch (e) {
        this.saveState = "error";
        this.saveError = String(e);
      }
    }
  }

  async save(): Promise<void> {
    if (this.mode !== "file" || !this.#handle) return;
    if (this.#saveTimer) clearTimeout(this.#saveTimer);
    this.#saveTimer = null;
    this.saveState = "saving";
    try {
      await writeHandle(this.#handle, this.plain);
      this.saveState = "saved";
      this.savedAt = new Date();
      this.saveError = "";
    } catch (e) {
      this.saveState = "error";
      this.saveError = e instanceof Error ? e.message : String(e);
    }
  }

  get hasPendingSave(): boolean {
    return this.#saveTimer !== null || this.saveState === "saving" || this.saveState === "error";
  }

  notify(text: string, kind: "info" | "error" | "success" = "info") {
    this.notice = { text, kind };
    if (this.#noticeTimer) clearTimeout(this.#noticeTimer);
    this.#noticeTimer = setTimeout(() => (this.notice = null), kind === "error" ? 8000 : 4000);
  }

  addEmployee() {
    const employee = newEmployee(newId("e"), "", "regular", 100);
    employee.short = "";
    this.employeeDraft = { employee, isNew: true };
  }

  editEmployee(employee: Employee) {
    this.employeeDraft = { employee: structuredClone(employee), isNew: false };
  }

  addWish(employeeId: string) {
    const first = daysOfMonth(this.month)[0];
    this.wishDraft = {
      wish: { id: newId("w"), employeeId, from: first, to: first, kind: "off", time: null, hard: true, weekdays: [], note: "" },
      isNew: true,
    };
  }

  editWish(wish: Wish) {
    this.wishDraft = { wish: structuredClone(wish), isNew: false };
  }

  openSettings(section: string | null = null) {
    if (this.tab !== "settings") this.settingsReturn = this.tab;
    this.settingsSection = section;
    this.tab = "settings";
  }

  // ---- confidential cost data ----

  get costsLocked(): boolean {
    return this.costs === null;
  }

  /** First use: protect the salaries of this file with a password. */
  async setupCosts(password: string): Promise<void> {
    this.#vaultKey = await newVaultKey(password);
    this.costs = defaultCostData();
    await this.#writeCosts();
  }

  /** Returns false if the password is wrong. */
  async unlockCosts(password: string): Promise<boolean> {
    const vault = this.plain.costVault;
    if (!vault) return false;
    try {
      const { vaultKey, content } = await unlock(vault, password);
      this.#vaultKey = vaultKey;
      this.costs = normalizeCostData(content);
      return true;
    } catch (e) {
      if (e instanceof WrongPasswordError) return false;
      throw e;
    }
  }

  lockCosts() {
    if (this.mode === "demo") return;
    this.costs = null;
    this.#vaultKey = null;
  }

  setCosts(costs: CostData): Promise<void> {
    this.costs = costs;
    return this.mode === "demo" ? Promise.resolve() : this.#writeCosts();
  }

  async changeCostPassword(password: string): Promise<void> {
    this.#vaultKey = await newVaultKey(password);
    await this.#writeCosts();
  }

  /** "Passwort vergessen": the salaries are gone and can be entered again. */
  resetCosts() {
    this.costs = null;
    this.#vaultKey = null;
    this.data.costVault = null;
    this.#changed();
  }

  #writeCosts(): Promise<void> {
    this.#vaultQueue = this.#vaultQueue
      .then(async () => {
        if (!this.#vaultKey || !this.costs) return;
        this.data.costVault = await seal(this.#vaultKey, this.costs);
        this.#changed();
      })
      .catch((e) => this.notify(`Gehälter konnten nicht gespeichert werden: ${e instanceof Error ? e.message : e}`, "error"));
    return this.#vaultQueue;
  }

  employee(id: string): Employee | undefined {
    return this.plain.employees.find((e) => e.id === id);
  }
}

export const store = new AppStore();
