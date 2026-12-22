import type { ISODate, ShiftType, Wish, WishKind } from "./types";
import { formatTime, weekdayOf, WEEKDAY_SHORT } from "./time";

export const WISH_KIND_LABELS: Record<WishKind, string> = {
  off: "Frei",
  vacation: "Urlaub",
  sick: "Krank",
  notBefore: "Nicht vor … Uhr",
  notAfter: "Nicht nach … Uhr",
  wantsWork: "Möchte arbeiten",
  earlyShift: "Frühschicht",
  midShift: "Mittelschicht",
  lateShift: "Spätschicht",
};

/** The kind of shift a wish asks for, or null for all other wishes. */
export function wishedShift(kind: WishKind): ShiftType | null {
  if (kind === "earlyShift") return "early";
  if (kind === "midShift") return "mid";
  return kind === "lateShift" ? "late" : null;
}

export function isAbsence(kind: WishKind): boolean {
  return kind === "vacation" || kind === "sick";
}

export function wishApplies(w: Wish, date: ISODate): boolean {
  if (date < w.from || date > w.to) return false;
  return w.weekdays.length === 0 || w.weekdays.includes(weekdayOf(date));
}

/** Absences are always binding; other wishes follow their hard flag. */
export function isHard(w: Wish): boolean {
  return isAbsence(w.kind) || w.hard;
}

export function describeWish(w: Wish): string {
  let text = WISH_KIND_LABELS[w.kind];
  if ((w.kind === "notBefore" || w.kind === "notAfter") && w.time !== null) {
    text = `${w.kind === "notBefore" ? "Nicht vor" : "Nicht nach"} ${formatTime(w.time)} Uhr`;
  }
  if (w.weekdays.length > 0) {
    text += ` (nur ${[...w.weekdays].sort().map((d) => WEEKDAY_SHORT[d]).join(", ")})`;
  }
  return text;
}
