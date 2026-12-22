// Privacy for the chat assistant: real names never leave the computer.
// People are sent as codes (P1, P2 …) and wishes as W1, W2 …; the codes stay the
// same for the whole conversation. Names typed by the user are replaced before
// sending, and codes in the assistant's answers are turned back into names.

import type { Employee } from "../domain/types";

export class Pseudonyms {
  #personCode = new Map<string, string>();
  #personId = new Map<string, string>();
  #wishCode = new Map<string, string>();
  #wishId = new Map<string, string>();

  /** Gives every (new) person a code; existing codes never change. */
  sync(employees: Employee[]): void {
    for (const e of employees) {
      if (this.#personCode.has(e.id)) continue;
      const code = `P${this.#personCode.size + 1}`;
      this.#personCode.set(e.id, code);
      this.#personId.set(code, e.id);
    }
  }

  person(employeeId: string): string {
    const code = this.#personCode.get(employeeId);
    if (!code) throw new Error(`No code for employee ${employeeId}`);
    return code;
  }

  personId(code: string): string | undefined {
    return this.#personId.get(code.trim().toUpperCase());
  }

  wish(wishId: string): string {
    let code = this.#wishCode.get(wishId);
    if (!code) {
      code = `W${this.#wishCode.size + 1}`;
      this.#wishCode.set(wishId, code);
      this.#wishId.set(code, wishId);
    }
    return code;
  }

  wishId(code: string): string | undefined {
    return this.#wishId.get(code.trim().toUpperCase());
  }
}

const LETTER = "[\\p{L}\\p{N}_]";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces every known name (full name, first or last name, short label) with the person's code. */
export function maskNames(text: string, employees: Employee[], codes: Pseudonyms): string {
  codes.sync(employees);
  const byName = new Map<string, Set<string>>();
  const byShort = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, code: string) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(code);
  };
  for (const e of employees) {
    const code = codes.person(e.id);
    const name = e.name.trim().replace(/\s+/g, " ");
    if (name.length >= 2) add(byName, name.toLowerCase(), code);
    for (const part of name.split(" ")) if (part.length >= 2) add(byName, part.toLowerCase(), code);
    // Short labels ("AB") only in capitals, so that words like "ab" stay untouched.
    if (e.short.trim().length >= 2) add(byShort, e.short.trim(), code);
  }
  const label = (set: Set<string>) => (set.size === 1 ? [...set][0] : `(${[...set].join(" oder ")})`);
  const replace = (input: string, map: Map<string, Set<string>>, flags: string) => {
    if (map.size === 0) return input;
    const terms = [...map.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");
    // Optional genitive: "Annas Urlaub" → "P1’s Urlaub".
    const re = new RegExp(`(?<!${LETTER})(${terms})(s|'s|’s)?(?!${LETTER})`, flags);
    return input.replace(re, (_, term: string, genitive: string | undefined) => {
      const key = flags.includes("i") ? term.toLowerCase() : term;
      return label(map.get(key)!) + (genitive ? "’s" : "");
    });
  };
  return replace(replace(text, byName, "giu"), byShort, "gu");
}

/** Turns codes in the assistant's text back into names (first name, or full name if it is shared). */
export function unmaskNames(text: string, employees: Employee[], codes: Pseudonyms): string {
  const first = (e: Employee) => e.name.trim().split(/\s+/)[0] ?? e.name;
  const counts = new Map<string, number>();
  for (const e of employees) counts.set(first(e).toLowerCase(), (counts.get(first(e).toLowerCase()) ?? 0) + 1);
  return text.replace(new RegExp(`(?<!${LETTER})P(\\d+)(?!${LETTER})`, "gu"), (match) => {
    const id = codes.personId(match);
    const e = id ? employees.find((x) => x.id === id) : undefined;
    if (!e) return match;
    return (counts.get(first(e).toLowerCase()) ?? 0) > 1 ? e.name : first(e);
  });
}
