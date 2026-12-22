import type { AppData, ISODate, Minutes, OpeningHours, ShiftTemplate, ShiftType, SpecialDay, Weekday } from "./types";
import { holidayOn, type Holiday } from "./holidays";
import { weekdayOf } from "./time";

export interface DayInfo {
  date: ISODate;
  weekday: Weekday;
  holiday?: Holiday;
  special?: SpecialDay;
  /** null = shop closed */
  hours: OpeningHours | null;
  /** Opener must be in by this time (opening − prep). */
  coverStart: Minutes;
  /** Closer stays until this time (closing + closing duties). */
  coverEnd: Minutes;
}

/** Opening hours for a date: special day > public holiday > weekday. */
export function dayInfo(data: Pick<AppData, "settings" | "specialDays">, date: ISODate): DayInfo {
  const { settings } = data;
  const weekday = weekdayOf(date);
  const holiday = holidayOn(date);
  const special = data.specialDays.find((s) => s.date === date);

  let hours: OpeningHours | null;
  if (special) hours = special.hours;
  else if (holiday && holiday.id in settings.holidayHours) hours = settings.holidayHours[holiday.id];
  else if (holiday) hours = settings.openingHours[0]; // holidays default to Sunday hours
  else hours = settings.openingHours[weekday];

  return {
    date,
    weekday,
    holiday,
    special,
    hours,
    coverStart: hours ? hours.open - settings.openerLeadMinutes : 0,
    coverEnd: hours ? hours.close + settings.closerTrailMinutes : 0,
  };
}

/** Concrete times of a template on a given day, or null if the shop is closed. */
export function resolveTemplate(t: ShiftTemplate, day: DayInfo): { start: Minutes; end: Minutes } | null {
  if (!day.hours) return null;
  const start = t.startAtOpening ? day.coverStart : t.start;
  const end = t.endAtClosing ? day.coverEnd : t.end;
  if (end <= start) return null;
  return { start, end };
}

/** Early = covers the opening prep, late = covers the closing duties, everything else = mid. */
export function shiftType(shift: { start: Minutes; end: Minutes }, day: DayInfo): ShiftType {
  if (day.hours && shift.start <= day.coverStart) return "early";
  if (day.hours && shift.end >= day.coverEnd) return "late";
  return "mid";
}
