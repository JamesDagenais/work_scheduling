import type { AppData } from "./types";
import type { Violation, ViolationCode } from "./checker";
import { formatHours, formatSignedHours, formatTime } from "./time";
import { describeWish } from "./wishes";
import { describeFixedTimes } from "./availability";

const t = (m: number | undefined) => (m === undefined ? "?" : formatTime(m));
const hrs = (m: number | undefined) => formatHours((m ?? 0) / 60);

/** Short category names, used for grouping and filters. */
export const VIOLATION_TITLES: Record<ViolationCode, string> = {
  NO_OPENER: "Keine Öffnung",
  NO_CLOSER: "Kein Schließdienst",
  COVERAGE_GAP: "Laden unbesetzt",
  HANDOVER: "Übergabe zu kurz",
  TOO_MANY_STAFF: "Zu viele Stammkräfte",
  ALONE_TOO_LONG: "Lange allein",
  UNDERSTAFFED: "Wenig Personal",
  UNTRAINED_SHIFT: "Nicht eingearbeitet",
  SHIFT_ON_CLOSED_DAY: "Schicht an Schließtag",
  DOUBLE_SHIFT: "Doppelschicht",
  SHIFT_INVALID: "Ungültige Schichtzeit",
  MAX_DAILY_WORK: "Höchstarbeitszeit",
  MIN_REST: "Ruhezeit",
  MAX_CONSECUTIVE: "Zu viele Tage am Stück",
  ABSENCE_CONFLICT: "Schicht trotz Abwesenheit",
  WISH_OFF: "Wunsch nicht erfüllt",
  WISH_TIME: "Wunsch nicht erfüllt",
  WISH_WORK: "Wunsch nicht erfüllt",
  WISH_SHIFT: "Wunsch nicht erfüllt",
  FIXED_TIMES: "Außerhalb der festen Zeiten",
  HOURS_RANGE: "Monatsstunden",
  NO_BUDDY: "In Einarbeitung allein",
};

/** Full German sentence for a violation (without the date, which the UI shows separately). */
export function describeViolation(v: Violation, data: AppData): string {
  const emp = v.employeeId ? data.employees.find((e) => e.id === v.employeeId) : undefined;
  const name = emp?.name ?? "Unbekannt";
  const wish = v.wishId ? data.wishes.find((w) => w.id === v.wishId) : undefined;
  const wishText = wish ? `„${describeWish(wish)}“${wish.note ? ` (${wish.note})` : ""}` : "";

  switch (v.code) {
    case "NO_OPENER":
      return `Niemand für die Öffnung eingeplant (ab ${t(v.from)} Uhr).`;
    case "NO_CLOSER":
      return `Niemand für den Schließdienst eingeplant (bis ${t(v.to)} Uhr).`;
    case "COVERAGE_GAP":
      return `Laden unbesetzt von ${t(v.from)} bis ${t(v.to)} Uhr.`;
    case "HANDOVER":
      return `${name} geht um ${t(v.to)} Uhr – Überschneidung nur ${v.amount} Min. (mind. ${v.limit} Min.).`;
    case "TOO_MANY_STAFF":
      return `${v.amount} Stammkräfte eingeplant (max. ${v.limit}; Personen in Einarbeitung und Werkstudenten zählen nicht).`;
    case "ALONE_TOO_LONG":
      return `${name} ist ${hrs(v.amount)} Std. allein (${t(v.from)}–${t(v.to)} Uhr, Ziel max. ${hrs(v.limit)} Std.).`;
    case "UNDERSTAFFED":
      return `Nur ${v.amount} ${v.amount === 1 ? "Person" : "Personen"} eingeplant (Ziel: ${v.limit}).`;
    case "UNTRAINED_SHIFT":
      return `${name} ist nicht für die ${v.amount === 0 ? "Öffnung" : "Schließung"} eingearbeitet (nur zur Einarbeitung neben einer eingearbeiteten Kraft).`;
    case "SHIFT_ON_CLOSED_DAY":
      return `${name} hat eine Schicht, obwohl der Laden geschlossen ist.`;
    case "DOUBLE_SHIFT":
      return `${name} hat mehrere Schichten am selben Tag.`;
    case "SHIFT_INVALID":
      return `${name}: ungültige Schichtzeit (Ende muss nach Beginn liegen, am selben Tag).`;
    case "MAX_DAILY_WORK":
      return `${name} arbeitet ${hrs(v.amount)} Std. (max. ${hrs(v.limit)} Std. laut ArbZG).`;
    case "MIN_REST":
      return `${name} hat nur ${hrs(v.amount)} Std. Ruhezeit seit der letzten Schicht (mind. ${hrs(v.limit)} Std. laut ArbZG).`;
    case "MAX_CONSECUTIVE":
      return `${name} arbeitet mehr als ${v.limit} Tage am Stück.`;
    case "ABSENCE_CONFLICT":
      return `${name} ist eingeplant, hat aber ${wishText || "Urlaub/Krankheit"}.`;
    case "WISH_OFF":
    case "WISH_TIME":
    case "WISH_WORK":
    case "WISH_SHIFT":
      return `${name}: Wunsch ${wishText} nicht erfüllt.`;
    case "FIXED_TIMES":
      return `${name} arbeitet nur ${emp ? describeFixedTimes(emp) : "zu festen Zeiten"}, ist aber ${t(v.from)}–${t(v.to)} Uhr eingeplant.`;
    case "NO_BUDDY":
      return `${name} ist in Einarbeitung und von ${t(v.from)} bis ${t(v.to)} Uhr ohne eingearbeitete Kraft.`;
    case "HOURS_RANGE":
      return `${name}: ${formatSignedHours(v.amount ?? 0)} Std. gegenüber Soll ${formatHours(emp?.monthlyHours ?? 0)} Std. (erlaubt ±${formatHours(v.limit ?? 0)}).`;
  }
}
