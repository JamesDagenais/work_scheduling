// One conversation with the assistant (Claude via the Anthropic API, called directly
// from the browser with the user's own API key). Names are replaced by codes before
// anything is sent; the model can only call the tools in ./tools, and its changes
// are applied by the app afterwards, each with an undo button.

import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages";
import type { AppData, ISODate, MonthKey } from "../domain/types";
import { dayInfo, resolveTemplate } from "../domain/calendar";
import { daysOfMonth, formatTime, longDateLabel, monthLabel, WEEKDAY_LONG, WEEKDAY_SHORT, weekdayOf } from "../domain/time";
import { maskNames, Pseudonyms, unmaskNames } from "./people";
import { runTool, TOOLS, type Change } from "./tools";

export const MODEL = "claude-haiku-5-5";
/** Model calls per user message (tool round trips included). */
const MAX_STEPS = 8;
/**
 * Tools that only propose changes. When a reply consists of nothing else and all of them
 * succeed, the card says everything, so the app skips the extra model call that would only
 * write a confirmation; their results are sent along with the next message instead.
 */
const PROPOSAL_TOOLS = new Set(["add_wish", "update_wish", "delete_wish", "set_preference"]);

const SYSTEM = `You are the scheduling assistant inside "Dienstplaner", the shift-planning app of a small shop in Germany. The person typing is the shop manager.

Privacy: staff appear only as codes (P1, P2, …) and wishes as W1, W2, …. The app replaced the real names before sending and turns the codes back into names when it shows your answer. Always refer to people by their code (e.g. "P3 hat …"). Never ask for real names or other personal details. If the message mentions someone who is not a code, the app did not recognise the name: ask who is meant (the person may be missing from the team or misspelled). "(P1 oder P4)" means the name fits several people: ask which one.

What you can do:
- record, change and delete wishes and absences (add_wish, update_wish, delete_wish)
- set someone's general preference for early, middle or late shifts (set_preference)
- answer questions about wishes and the shift plan (list_wishes, list_shifts)
You cannot create or edit shifts, plan the month or see salaries. If asked, say so briefly and point to the app (e.g. the "Plan erstellen" button).

Changes: the app applies your changes right after your reply and shows them as a card with an undo button. When you make changes, call the tools right away without writing anything: the app confirms to the user itself. Put all changes of one request into the same reply (several tool calls are fine). Write text only to answer a question, to ask back, or to explain a problem.

Understanding requests:
- Dates without a month refer to the month shown in the plan (see <context>). "bis" is inclusive. Relative dates ("morgen", "nächsten Montag") are counted from today.
- frei / kann nicht / hat keine Zeit → off. Urlaub → vacation. krank → sick. möchte arbeiten / will mehr Schichten → wantsWork.
- möchte Frühschicht / Mittelschicht / Spätschicht (on certain dates) → earlyShift / midShift / lateShift.
- "nicht früh" / "erst ab …" → notBefore. Without a time, use the start of the earliest shift template that is not an opening shift.
- "nicht spät" / "nur bis …" / "keine Abende" → notAfter. Without a time, use the end of the latest shift template that is not a closing shift.
- "montags", "jeden Dienstag" → weekdays, with the shown month as range unless said otherwise.
- binding is true unless the user calls it a soft wish ("wenn möglich", "lieber", "gern"). Absences are always binding.
- A lasting general preference ("arbeitet lieber früh", "am liebsten Mittelschicht") → set_preference. A preference for certain dates → a wish.
- Permanently fixed working times ("arbeitet grundsätzlich nur sonntags 13–20 Uhr") cannot be set by you: point to "Person bearbeiten" → "Arbeitet nur zu festen Zeiten".
- To change or delete wishes, look them up with list_wishes first.
- If something is unclear (which person, which month, what time), ask one short question instead of guessing.

Answer in German, formal "Sie", short and friendly. Plain sentences, at most a short list; no headings or tables. Never mention W-codes to the user.`;

export interface ViewState {
  data: AppData;
  /** Month shown in the plan. */
  month: MonthKey;
  today: ISODate;
  /** Status of earlier change cards, e.g. ["#1 applied", "#2 undone by the user"]. */
  proposals: string[];
}

export interface TurnResult {
  reply: string;
  changes: Change[];
  /** The user's message exactly as it was sent (names replaced). */
  sent: string;
}

/** Errors worth showing to the user as they are. */
export class AssistantError extends Error {}

export class AssistantSession {
  readonly codes = new Pseudonyms();
  #client: Anthropic;
  #messages: BetaMessageParam[] = [];
  /** Results of the last proposal tools, sent at the start of the next message. */
  #pendingResults: BetaToolResultBlockParam[] = [];

  /** `fetch` can be replaced for tests. */
  constructor(apiKey: string, fetchImpl?: typeof fetch) {
    // The app has no server: the key stays in this browser and requests go straight to Anthropic.
    this.#client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  }

  /** Only for tests: what has been sent so far. */
  get history(): readonly BetaMessageParam[] {
    return this.#messages;
  }

  async send(text: string, view: ViewState): Promise<TurnResult> {
    const { data } = view;
    const sent = maskNames(text.trim(), data.employees, this.codes);
    const start = this.#messages.length;
    const carried = this.#pendingResults;
    this.#pendingResults = [];
    this.#messages.push({
      role: "user",
      content: [
        ...carried,
        { type: "text", text: context(view, this.codes) },
        { type: "text", text: sent },
      ],
    });

    const changes: Change[] = [];
    const replies: string[] = [];
    try {
      for (let step = 0; ; step++) {
        if (step === MAX_STEPS) throw new AssistantError("Der Assistent hat zu viele Schritte gebraucht. Bitte die Anfrage einfacher formulieren.");
        const response = await this.#client.beta.messages.create({
          model: MODEL,
          max_tokens: 16000,
          output_config: { effort: "low" },
          cache_control: { type: "ephemeral" },
          system: SYSTEM,
          tools: TOOLS,
          messages: this.#messages,
        });
        this.#messages.push({ role: "assistant", content: response.content });
        for (const block of response.content) if (block.type === "text" && block.text.trim()) replies.push(block.text.trim());

        if (response.stop_reason === "tool_use") {
          const results: BetaToolResultBlockParam[] = [];
          let onlyProposals = true;
          for (const block of response.content) {
            if (block.type !== "tool_use") continue;
            const outcome = runTool(block.name, block.input, { data, codes: this.codes, changes });
            results.push({ type: "tool_result", tool_use_id: block.id, content: outcome.content, is_error: outcome.isError });
            if (!PROPOSAL_TOOLS.has(block.name) || outcome.isError) onlyProposals = false;
          }
          if (onlyProposals) {
            this.#pendingResults = results;
            break;
          }
          this.#messages.push({ role: "user", content: results });
          continue;
        }
        if (response.stop_reason === "pause_turn") continue;
        if (response.stop_reason === "refusal") throw new AssistantError("Diese Anfrage kann der Assistent nicht bearbeiten.");
        if (response.stop_reason === "max_tokens") throw new AssistantError("Die Antwort war zu lang. Bitte die Anfrage aufteilen.");
        break;
      }
    } catch (e) {
      // Forget the failed turn so the conversation stays consistent; the user can simply try again.
      this.#messages.length = start;
      this.#pendingResults = carried;
      throw friendlyError(e);
    }

    const reply = unmaskNames(replies.join("\n\n"), data.employees, this.codes);
    const done = changes.length === 1 ? "Ich habe einen Eintrag gemacht." : `Ich habe ${changes.length} Einträge gemacht.`;
    return { reply: reply || (changes.length ? done : "Erledigt."), changes, sent };
  }
}

/** Facts the model needs for this message: dates, people (as codes), shift times. No names, no salaries. */
function context(view: ViewState, codes: Pseudonyms): string {
  const { data, month, today } = view;
  codes.sync(data.employees);
  const days = daysOfMonth(month);
  const people = data.employees.map((e) => {
    const kind = e.kind === "student" ? "working student" : e.inTraining ? "regular, in training" : "regular";
    return `${codes.person(e.id)} (${e.active ? kind : "no longer in the team"})`;
  });
  // Template times on a normal weekday of the shown month.
  const sample = days.map((d) => dayInfo(data, d)).find((d) => d.weekday >= 1 && d.weekday <= 5 && d.hours && !d.holiday && !d.special);
  const templates = data.templates.map((t) => {
    const times = sample ? resolveTemplate(t, sample) : null;
    const tags = [t.startAtOpening && "opening shift", t.endAtClosing && "closing shift", t.forStudents && "working students only"].filter(Boolean);
    return `${t.name}${times ? ` ${formatTime(times.start)}–${formatTime(times.end)}` : ""}${tags.length ? ` (${tags.join(", ")})` : ""}`;
  });
  const hours = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = data.settings.openingHours[d];
    return `${WEEKDAY_SHORT[d]} ${h ? `${formatTime(h.open)}–${formatTime(h.close)}` : "closed"}`;
  });
  const closed = Object.values(data.months).filter((m) => m.closed).map((m) => m.month).sort();
  const lines = [
    `Today: ${WEEKDAY_LONG[weekdayOf(today)]}, ${today}`,
    `Month shown in the plan: ${monthLabel(month)} (${days[0]} to ${days[days.length - 1]}; the 1st is a ${WEEKDAY_LONG[weekdayOf(days[0])]})`,
    `People: ${people.join(", ")}`,
    `Shift templates (times on a normal weekday${sample ? `, e.g. ${longDateLabel(sample.date)}` : ""}): ${templates.join("; ")}`,
    `Opening hours: ${hours.join(", ")}`,
  ];
  if (closed.length) lines.push(`Closed months (read-only): ${closed.join(", ")}`);
  if (view.proposals.length) lines.push(`Earlier changes: ${view.proposals.join(", ")}`);
  return `<context>\n${lines.join("\n")}\n</context>`;
}

function friendlyError(e: unknown): Error {
  if (e instanceof AssistantError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AssistantError("Der API-Schlüssel wird nicht akzeptiert. Bitte prüfen oder neu eingeben.");
  if (e instanceof Anthropic.PermissionDeniedError) return new AssistantError("Der API-Schlüssel hat keine Berechtigung für dieses Modell.");
  if (e instanceof Anthropic.RateLimitError) return new AssistantError("Zu viele Anfragen in kurzer Zeit. Bitte einen Moment warten.");
  if (e instanceof Anthropic.APIConnectionError) return new AssistantError("Keine Verbindung zum Assistenten. Ist das Internet verfügbar?");
  if (e instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(e.message)) return new AssistantError("Das Guthaben im Anthropic-Konto ist aufgebraucht.");
    return new AssistantError(`Anfrage abgelehnt: ${e.message}`);
  }
  if (e instanceof Anthropic.APIError) return new AssistantError(`Der Assistent ist gerade nicht erreichbar (${e.status ?? "Fehler"}). Bitte später erneut versuchen.`);
  return e instanceof Error ? e : new Error(String(e));
}
