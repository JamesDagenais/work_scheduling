// Fixed working times: some people only work on certain weekdays, e.g. "nur sonntags 13–20 Uhr"
// or "nur mittwochs spät". This is a limit, not a standing booking: the scheduler never plans
// them at any other time, but may leave them out in a week.

import type { Employee, FixedTime, Minutes, Settings, ShiftType, Weekday } from "./types";
import { shiftType, type DayInfo } from "./calendar";
import { paidMinutes } from "./hours";
import { shiftLabel, WEEKDAY_SHORT } from "./time";

export const SHIFT_TYPE_LABELS: Record<ShiftType, string> = { early: "Früh", mid: "Mitte", late: "Spät" };

/** A window cut short by the day's opening hours is only worth planning from this length on. */
const MIN_SHIFT = 120;

export function hasFixedTimes(emp: Employee): boolean {
  return emp.fixedTimes.length > 0;
}

/** The person's rule for a weekday; undefined = does not work on that weekday (or has no fixed times). */
export function fixedTimeOn(emp: Employee, weekday: Weekday): FixedTime | undefined {
  return emp.fixedTimes.find((f) => f.weekday === weekday);
}

/** Can this person work at all on that day? */
export function worksOn(emp: Employee, day: DayInfo): boolean {
  return !hasFixedTimes(emp) || fixedTimeOn(emp, day.weekday) !== undefined;
}

/** Does a shift respect the person's fixed times? */
export function fitsFixedTimes(emp: Employee, shift: { start: Minutes; end: Minutes }, day: DayInfo): boolean {
  if (!hasFixedTimes(emp)) return true;
  const rule = fixedTimeOn(emp, day.weekday);
  if (!rule) return false;
  if (rule.shift === "any") return true;
  if (rule.shift === "hours") return shift.start >= rule.start && shift.end <= rule.end;
  return shiftType(shift, day) === rule.shift;
}

/**
 * The shift that exactly fills the person's fixed hours on a day ("So 13–20"), within the time the
 * shop is staffed. null without fixed hours, or if the window is too long to be one shift
 * (then ordinary shifts within it are planned).
 */
export function exactShift(emp: Employee, day: DayInfo, settings: Settings): { start: Minutes; end: Minutes } | null {
  const rule = fixedTimeOn(emp, day.weekday);
  if (!rule || rule.shift !== "hours" || !day.hours) return null;
  const start = Math.max(rule.start, day.coverStart);
  const end = Math.min(rule.end, day.coverEnd);
  if (end - start < Math.min(MIN_SHIFT, rule.end - rule.start)) return null;
  return paidMinutes({ start, end }, settings) <= settings.maxDailyWorkMinutes ? { start, end } : null;
}

/** "Mi Spät, So 13–20"; empty without fixed times. */
export function describeFixedTimes(emp: Employee): string {
  const monFirst = (d: Weekday) => (d + 6) % 7;
  return [...emp.fixedTimes]
    .sort((a, b) => monFirst(a.weekday) - monFirst(b.weekday))
    .map((f) => {
      const day = WEEKDAY_SHORT[f.weekday];
      if (f.shift === "any") return day;
      return `${day} ${f.shift === "hours" ? shiftLabel(f.start, f.end) : SHIFT_TYPE_LABELS[f.shift]}`;
    })
    .join(", ");
}
