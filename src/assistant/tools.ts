// The assistant's tools. They read the plan and collect changes without touching it;
// the app applies the collected changes after the reply and the user can undo them.
// Everything that goes back to the model uses codes (P1, W1) instead of names.

import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages";
import type { AppData, Employee, ISODate, ShiftPreference, Weekday, Wish, WishKind } from "../domain/types";
import { addDays, dayLabel, diffDays, formatTime, longDateLabel, monthOf, parseTime, WEEKDAY_SHORT, weekdayOf } from "../domain/time";
import { describeWish, isAbsence, wishApplies } from "../domain/wishes";
import { deleteWish, upsertWish } from "../domain/actions";
import { newId } from "../domain/defaults";
import { maskNames, unmaskNames, type Pseudonyms } from "./people";

/** A change made by the assistant; the app applies it after the reply (undo: invertChanges). */
export type Change =
  | { type: "addWish"; wish: Wish }
  | { type: "updateWish"; before: Wish; after: Wish }
  | { type: "deleteWish"; wish: Wish }
  | { type: "setPreference"; employeeId: string; before: ShiftPreference; after: ShiftPreference };

const KINDS: WishKind[] = ["off", "vacation", "sick", "notBefore", "notAfter", "wantsWork", "earlyShift", "midShift", "lateShift"];
const PREFERENCES: ShiftPreference[] = ["none", "early", "mid", "late"];
/** Index = Weekday (0 = Sunday). */
const DAY_CODES = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });

const wishProperties = {
  person: { type: "string", description: "Person code, e.g. P3." },
  kind: {
    type: "string",
    enum: KINDS,
    description:
      "off = day off wanted / cannot work; vacation = Urlaub; sick = krank; notBefore = cannot start before `time`; " +
      "notAfter = cannot work after `time`; wantsWork = would like to work; " +
      "earlyShift / midShift / lateShift = wants that kind of shift (on a single day: works that day in that shift; in a longer range: only that kind when working).",
  },
  from: { type: "string", format: "date", description: "First day (YYYY-MM-DD)." },
  to: { type: "string", format: "date", description: "Last day, inclusive (YYYY-MM-DD). Same as `from` for a single day." },
  time: nullable({ type: "string", description: "HH:MM. Only for notBefore / notAfter, otherwise null." }),
  binding: {
    type: "boolean",
    description: "true = must be respected (default); false = only a soft wish (\"wenn möglich\"). Absences are always binding.",
  },
  weekdays: {
    type: "array",
    items: { type: "string", enum: DAY_CODES },
    description: "Only on these weekdays within the range (e.g. [\"Mo\"] for \"montags\"); empty = every day.",
  },
  note: { type: "string", description: "Optional short note in German, otherwise empty." },
};
const wishRequired = ["person", "kind", "from", "to", "time", "binding", "weekdays", "note"];

const rangeProperties = {
  from: { type: "string", format: "date", description: "First day (YYYY-MM-DD)." },
  to: { type: "string", format: "date", description: "Last day, inclusive (YYYY-MM-DD)." },
  person: nullable({ type: "string", description: "Person code to filter by, or null for everyone." }),
};

export const TOOLS: BetaTool[] = [
  {
    name: "add_wish",
    description:
      "Propose a new wish or absence for one person (day off, vacation, sickness, time limit, wants to work). " +
      "Call this whenever the user tells you about someone's availability. Several calls for several people or ranges are fine. " +
      "The app applies it right away; the user can undo it.",
    strict: true,
    input_schema: { type: "object", properties: wishProperties, required: wishRequired, additionalProperties: false },
  },
  {
    name: "update_wish",
    description:
      "Propose changing an existing wish (e.g. new dates or time). Look it up with list_wishes first and pass all fields with their new values.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { wish: { type: "string", description: "Wish code, e.g. W2." }, ...wishProperties },
      required: ["wish", ...wishRequired],
      additionalProperties: false,
    },
  },
  {
    name: "delete_wish",
    description: "Propose deleting an existing wish. Look it up with list_wishes first.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { wish: { type: "string", description: "Wish code, e.g. W2." } },
      required: ["wish"],
      additionalProperties: false,
    },
  },
  {
    name: "set_preference",
    description:
      "Propose someone's general, lasting shift preference (mainly early, middle or late shifts, or none). " +
      "Use a wish instead when it is only about certain dates.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        person: { type: "string", description: "Person code, e.g. P3." },
        preference: { type: "string", enum: PREFERENCES, description: "early, mid, late or none." },
      },
      required: ["person", "preference"],
      additionalProperties: false,
    },
  },
  {
    name: "list_wishes",
    description: "List wishes and absences that overlap a date range, optionally for one person. Use it to answer questions and before changing or deleting a wish.",
    strict: true,
    input_schema: { type: "object", properties: rangeProperties, required: ["from", "to", "person"], additionalProperties: false },
  },
  {
    name: "list_shifts",
    description: "List the planned shifts (and absences) per day in a date range of at most 62 days, optionally for one person. Use it for questions like \"Wer arbeitet am Samstag?\".",
    strict: true,
    input_schema: { type: "object", properties: rangeProperties, required: ["from", "to", "person"], additionalProperties: false },
  },
];

// ---------------------------------------------------------------------------
// Running tools
// ---------------------------------------------------------------------------

export interface ToolContext {
  /** Plain snapshot of the plan. */
  data: AppData;
  codes: Pseudonyms;
  /** Proposals collected in this turn. */
  changes: Change[];
}

export interface ToolOutcome {
  content: string;
  isError: boolean;
}

/** Wrong input from the model: reported back to it so it can correct itself or ask the user. */
class InputError extends Error {}

export function runTool(name: string, input: unknown, ctx: ToolContext): ToolOutcome {
  const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  try {
    switch (name) {
      case "add_wish": return ok(addWish(ctx, args));
      case "update_wish": return ok(updateWish(ctx, args));
      case "delete_wish": return ok(removeWish(ctx, args));
      case "set_preference": return ok(setPreference(ctx, args));
      case "list_wishes": return ok(listWishes(ctx, args));
      case "list_shifts": return ok(listShifts(ctx, args));
      default: return { content: `Unknown tool "${name}".`, isError: true };
    }
  } catch (e) {
    if (e instanceof InputError) return { content: e.message, isError: true };
    throw e;
  }
}

const ok = (content: string): ToolOutcome => ({ content, isError: false });
const PROPOSED = "Done. The app applies it after your reply and shows it as a card with an undo button.";

function addWish(ctx: ToolContext, args: Record<string, unknown>): string {
  const wish = readWish(ctx, args, newId("w"));
  const same = ctx.data.wishes.find((w) => sameWish(w, wish));
  if (same) throw new InputError(`This wish already exists as ${ctx.codes.wish(same.id)}.`);
  ctx.codes.wish(wish.id); // so it can be referred to later
  ctx.changes.push({ type: "addWish", wish });
  return PROPOSED;
}

function updateWish(ctx: ToolContext, args: Record<string, unknown>): string {
  const before = existingWish(ctx, args.wish);
  const after = readWish(ctx, args, before.id);
  if (sameWish(before, after) && before.note === after.note) throw new InputError("Nothing would change.");
  ctx.changes.push({ type: "updateWish", before, after });
  return PROPOSED;
}

function removeWish(ctx: ToolContext, args: Record<string, unknown>): string {
  const wish = existingWish(ctx, args.wish);
  checkOpenMonths(ctx.data, wish.from, wish.to);
  ctx.changes.push({ type: "deleteWish", wish });
  return PROPOSED;
}

function setPreference(ctx: ToolContext, args: Record<string, unknown>): string {
  const emp = person(ctx, args.person);
  const preference = args.preference as ShiftPreference;
  if (!PREFERENCES.includes(preference)) throw new InputError(`Unknown preference "${String(args.preference)}".`);
  if (emp.preference === preference) throw new InputError(`${ctx.codes.person(emp.id)} already has this preference.`);
  ctx.changes.push({ type: "setPreference", employeeId: emp.id, before: emp.preference, after: preference });
  return PROPOSED;
}

function listWishes(ctx: ToolContext, args: Record<string, unknown>): string {
  const { from, to } = range(args, 400);
  const who = args.person == null ? null : person(ctx, args.person, true).id;
  const found = ctx.data.wishes
    .filter((w) => w.from <= to && w.to >= from && (who === null || w.employeeId === who))
    .sort((a, b) => a.from.localeCompare(b.from) || a.employeeId.localeCompare(b.employeeId));
  if (found.length === 0) return `No wishes or absences between ${from} and ${to}.`;
  return found.map((w) => wishLine(ctx, w)).join("\n");
}

function listShifts(ctx: ToolContext, args: Record<string, unknown>): string {
  const { from, to } = range(args, 62);
  const who = args.person == null ? null : person(ctx, args.person, true).id;
  const templates = new Map(ctx.data.templates.map((t) => [t.id, t.name]));
  const lines: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const shifts = (ctx.data.months[monthOf(day)]?.assignments ?? [])
      .filter((a) => a.date === day && (who === null || a.employeeId === who))
      .sort((a, b) => a.start - b.start)
      .map((a) => `${ctx.codes.person(a.employeeId)} ${formatTime(a.start)}–${formatTime(a.end)}${a.templateId && templates.has(a.templateId) ? ` (${templates.get(a.templateId)})` : ""}`);
    const away = ctx.data.wishes
      .filter((w) => isAbsence(w.kind) && wishApplies(w, day) && (who === null || w.employeeId === who))
      .map((w) => `${ctx.codes.person(w.employeeId)} ${w.kind === "vacation" ? "Urlaub" : "krank"}`);
    const parts = [shifts.length ? shifts.join("; ") : "no shifts planned", ...(away.length ? [`absent: ${away.join(", ")}`] : [])];
    lines.push(`${day} (${DAY_CODES[weekdayOf(day)]}): ${parts.join(" · ")}`);
  }
  return lines.join("\n");
}

// ---- input helpers ----

function person(ctx: ToolContext, code: unknown, includeFormer = false): Employee {
  const id = typeof code === "string" ? ctx.codes.personId(code) : undefined;
  const emp = id ? ctx.data.employees.find((e) => e.id === id) : undefined;
  if (!emp) throw new InputError(`Unknown person "${String(code)}". Use one of the codes from the context.`);
  if (!emp.active && !includeFormer) throw new InputError(`${ctx.codes.person(emp.id)} is no longer in the team.`);
  return emp;
}

function existingWish(ctx: ToolContext, code: unknown): Wish {
  const id = typeof code === "string" ? ctx.codes.wishId(code) : undefined;
  const wish = id ? ctx.data.wishes.find((w) => w.id === id) : undefined;
  if (!wish) throw new InputError(`Wish "${String(code)}" does not exist (anymore). Changes made in this reply only exist once the reply is finished.`);
  return wish;
}

function date(value: unknown, field: string): ISODate {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) return value;
  }
  throw new InputError(`"${field}" must be a valid date (YYYY-MM-DD).`);
}

function range(args: Record<string, unknown>, maxDays: number): { from: ISODate; to: ISODate } {
  const from = date(args.from, "from");
  const to = date(args.to, "to");
  if (to < from) throw new InputError(`"to" is before "from".`);
  if (diffDays(from, to) >= maxDays) throw new InputError(`At most ${maxDays} days at once.`);
  return { from, to };
}

function checkOpenMonths(data: AppData, from: ISODate, to: ISODate): void {
  for (let m = monthOf(from); m <= monthOf(to); m = monthOf(addDays(`${m}-28`, 7))) {
    if (data.months[m]?.closed) throw new InputError(`${m} is already closed (abgeschlossen) and cannot be changed.`);
  }
}

function readWish(ctx: ToolContext, args: Record<string, unknown>, id: string): Wish {
  const emp = person(ctx, args.person);
  const kind = args.kind as WishKind;
  if (!KINDS.includes(kind)) throw new InputError(`Unknown kind "${String(args.kind)}".`);
  const { from, to } = range(args, 366);
  checkOpenMonths(ctx.data, from, to);

  let time = null;
  if (kind === "notBefore" || kind === "notAfter") {
    time = typeof args.time === "string" ? parseTime(args.time) : null;
    if (time === null) throw new InputError(`${kind} needs a time (HH:MM).`);
  }
  const codes = Array.isArray(args.weekdays) ? args.weekdays : [];
  const weekdays = [...new Set(codes.map((c) => DAY_CODES.indexOf(String(c))))].sort() as Weekday[];
  if (weekdays.some((d) => d < 0)) throw new InputError("Unknown weekday; use Mo, Di, Mi, Do, Fr, Sa, So.");
  const wish: Wish = {
    id,
    employeeId: emp.id,
    from,
    to,
    kind,
    time,
    hard: isAbsence(kind) || args.binding !== false,
    weekdays,
    note: typeof args.note === "string" ? unmaskNames(args.note.trim(), ctx.data.employees, ctx.codes).slice(0, 200) : "",
  };
  let anyDay = false;
  for (let day = from; day <= to && !anyDay; day = addDays(day, 1)) anyDay = wishApplies(wish, day);
  if (!anyDay) throw new InputError("None of the days in this range falls on the given weekdays.");
  return wish;
}

function sameWish(a: Wish, b: Wish): boolean {
  return a.employeeId === b.employeeId && a.kind === b.kind && a.from === b.from && a.to === b.to &&
    a.time === b.time && a.hard === b.hard && a.weekdays.join() === b.weekdays.join();
}

function wishLine(ctx: ToolContext, w: Wish): string {
  const parts = [
    ctx.codes.wish(w.id),
    ctx.codes.person(w.employeeId),
    w.kind,
    w.from === w.to ? w.from : `${w.from} to ${w.to}`,
  ];
  if (w.time !== null) parts.push(`time ${formatTime(w.time)}`);
  parts.push(isAbsence(w.kind) || w.hard ? "binding" : "soft");
  if (w.weekdays.length) parts.push(`weekdays ${w.weekdays.map((d) => DAY_CODES[d]).join(", ")}`);
  if (w.note) parts.push(`note: ${maskNames(w.note, ctx.data.employees, ctx.codes)}`);
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------
// Applying and showing proposals
// ---------------------------------------------------------------------------

/** Why a proposal can no longer be applied (the plan changed meanwhile), or null. */
export function staleReason(data: AppData, changes: Change[]): string | null {
  for (const c of changes) {
    const employeeId = c.type === "addWish" || c.type === "deleteWish" ? c.wish.employeeId : c.type === "updateWish" ? c.after.employeeId : c.employeeId;
    if (!data.employees.some((e) => e.id === employeeId)) return "Die Person gibt es nicht mehr.";
    if (c.type === "updateWish" || c.type === "deleteWish") {
      const now = data.wishes.find((w) => w.id === (c.type === "updateWish" ? c.before.id : c.wish.id));
      const was = c.type === "updateWish" ? c.before : c.wish;
      if (!now || JSON.stringify(now) !== JSON.stringify(was)) return "Der Wunsch wurde inzwischen geändert oder gelöscht.";
    }
    if (c.type === "addWish" && data.wishes.some((w) => w.id === c.wish.id)) return "Schon übernommen.";
  }
  return null;
}

/** The changes that undo `changes` (in reverse order). */
export function invertChanges(changes: Change[]): Change[] {
  return [...changes].reverse().map((c): Change => {
    if (c.type === "addWish") return { type: "deleteWish", wish: c.wish };
    if (c.type === "deleteWish") return { type: "addWish", wish: c.wish };
    if (c.type === "updateWish") return { type: "updateWish", before: c.after, after: c.before };
    return { type: "setPreference", employeeId: c.employeeId, before: c.after, after: c.before };
  });
}

export function applyChanges(data: AppData, changes: Change[]): void {
  for (const c of changes) {
    if (c.type === "addWish") upsertWish(data, structuredClone(c.wish));
    else if (c.type === "updateWish") upsertWish(data, structuredClone(c.after));
    else if (c.type === "deleteWish") deleteWish(data, c.wish.id);
    else {
      const emp = data.employees.find((e) => e.id === c.employeeId);
      if (emp) emp.preference = c.after;
    }
  }
}

const PREFERENCE_LABELS: Record<ShiftPreference, string> = { none: "keine", early: "Frühschicht", mid: "Mittelschicht", late: "Spätschicht" };

/** "Mi, 06.01. – Do, 07.01.2027" */
export function rangeLabel(from: ISODate, to: ISODate): string {
  if (from === to) return longDateLabel(from);
  const start = from.slice(0, 4) === to.slice(0, 4) ? `${WEEKDAY_SHORT[weekdayOf(from)]}, ${dayLabel(from)}` : longDateLabel(from);
  return `${start} – ${longDateLabel(to)}`;
}

function wishText(w: Wish): string {
  let text = `${describeWish(w)} · ${rangeLabel(w.from, w.to)}`;
  if (!isAbsence(w.kind)) text += w.hard ? " · verbindlich" : " · wenn möglich";
  if (w.note) text += ` · „${w.note}“`;
  return text;
}

/** How a proposal is shown on the card – written by the app, not by the model. */
export function describeChange(c: Change, data: AppData): { action: string; who: string; what: string } {
  const name = (id: string) => data.employees.find((e) => e.id === id)?.name ?? "Unbekannt";
  switch (c.type) {
    case "addWish": return { action: "Neu", who: name(c.wish.employeeId), what: wishText(c.wish) };
    case "updateWish": return { action: "Ändern", who: name(c.after.employeeId), what: `${wishText(c.before)} → ${wishText(c.after)}` };
    case "deleteWish": return { action: "Löschen", who: name(c.wish.employeeId), what: wishText(c.wish) };
    case "setPreference":
      return { action: "Vorliebe", who: name(c.employeeId), what: `${PREFERENCE_LABELS[c.before]} → ${PREFERENCE_LABELS[c.after]}` };
  }
}
