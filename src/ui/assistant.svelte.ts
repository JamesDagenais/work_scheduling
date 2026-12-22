// State of the chat panel: the conversation, change cards (with undo) and the API key.
// The conversation is kept in memory only (never saved to the plan file) and
// starts over when another plan is opened.

import { store } from "./store.svelte";
import { AssistantSession } from "../assistant/session";
import { applyChanges, invertChanges, staleReason, type Change } from "../assistant/tools";
import { forgetApiKey, loadApiKey, saveApiKey } from "../assistant/apiKey";
import type { ISODate } from "../domain/types";

/** applied = in the plan; undone = taken back by the user; stale = could not be applied. */
export type CardStatus = "applied" | "undone" | "stale";

export interface ProposalCard {
  no: number;
  changes: Change[];
  status: CardStatus;
  note: string;
}

export interface ChatEntry {
  id: number;
  role: "user" | "assistant" | "error";
  text: string;
  /** User messages: the text as it was sent (names replaced). */
  sent?: string;
  card?: ProposalCard;
  /** Assistant replies: how long the answer took. */
  seconds?: number;
}

function today(): ISODate {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

class AssistantState {
  entries = $state<ChatEntry[]>([]);
  busy = $state(false);
  apiKey = $state(loadApiKey());
  #session: AssistantSession | null = null;
  #generation = -1;
  #nextId = 1;
  #nextCard = 1;

  get hasKey(): boolean {
    return this.apiKey.length > 0;
  }

  setKey(key: string) {
    saveApiKey(key);
    this.apiKey = key.trim();
    this.#session = null;
  }

  forgetKey() {
    forgetApiKey();
    this.apiKey = "";
    this.#session = null;
  }

  /** A different plan was opened: start a fresh conversation. */
  syncPlan() {
    if (this.#generation === store.generation) return;
    this.#generation = store.generation;
    this.entries = [];
    this.#session = null;
    this.#nextCard = 1;
  }

  async send(text: string) {
    this.syncPlan();
    if (!text.trim() || this.busy || !this.hasKey) return;
    this.#session ??= new AssistantSession(this.apiKey);
    const entry: ChatEntry = { id: this.#nextId++, role: "user", text: text.trim() };
    this.entries.push(entry);
    this.busy = true;
    const generation = store.generation;
    const started = performance.now();
    try {
      const proposals = this.entries.filter((e) => e.card).map((e) => {
        const c = e.card!;
        return `#${c.no} ${c.status === "applied" ? "applied" : c.status === "undone" ? "undone by the user" : "could not be applied"}`;
      });
      const result = await this.#session.send(text, { data: store.plain, month: store.month, today: today(), proposals });
      if (generation !== store.generation) return; // the plan was closed meanwhile
      const last = this.entries.find((e) => e.id === entry.id);
      if (last) last.sent = result.sent;
      const card: ProposalCard | undefined = result.changes.length ? { no: this.#nextCard++, changes: result.changes, status: "applied", note: "" } : undefined;
      if (card) this.#apply(card);
      this.entries.push({
        id: this.#nextId++,
        role: "assistant",
        text: result.reply,
        seconds: (performance.now() - started) / 1000,
        card,
      });
    } catch (e) {
      if (generation !== store.generation) return;
      this.entries.push({ id: this.#nextId++, role: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      this.busy = false;
    }
  }

  /** The assistant's changes go straight into the plan (one undo step). */
  #apply(card: ProposalCard) {
    const reason = staleReason(store.plain, card.changes);
    if (reason) {
      card.status = "stale";
      card.note = reason;
      return;
    }
    store.update((d) => applyChanges(d, card.changes));
  }

  /** Takes back exactly this card's changes, even if other edits happened since. */
  undo(card: ProposalCard) {
    const inverse = invertChanges($state.snapshot(card.changes) as Change[]);
    const reason = staleReason(store.plain, inverse);
    if (reason) {
      card.note = `Rückgängig nicht möglich: ${reason}`;
      return;
    }
    store.update((d) => applyChanges(d, inverse));
    card.status = "undone";
    card.note = "";
  }
}

export const assistant = new AssistantState();
