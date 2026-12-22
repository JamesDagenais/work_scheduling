// Helpers that make the list of problems easier to read.
import type { AppData, ISODate, MonthKey } from "./types";
import type { Violation } from "./checker";
import { dayInfo } from "./calendar";
import { isFullStaff } from "./checker";
import { daysOfMonth } from "./time";

const EMPTY_DAY_CODES = new Set(["NO_OPENER", "NO_CLOSER", "COVERAGE_GAP"]);

/** Open days on which no regular staff is planned yet. */
export function emptyOpenDays(data: AppData, month: MonthKey): ISODate[] {
  const staffed = new Set(
    (data.months[month]?.assignments ?? [])
      .filter((a) => {
        const emp = data.employees.find((e) => e.id === a.employeeId);
        return emp !== undefined && isFullStaff(emp);
      })
      .map((a) => a.date),
  );
  return daysOfMonth(month).filter((d) => dayInfo(data, d).hours !== null && !staffed.has(d));
}

/** Violations without the three that every empty day produces (they are summarised instead). */
export function withoutEmptyDayNoise(violations: Violation[], emptyDays: ISODate[]): Violation[] {
  const empty = new Set(emptyDays);
  return violations.filter((v) => !(v.date && empty.has(v.date) && EMPTY_DAY_CODES.has(v.code)));
}

/** ["2027-01-01","2027-01-02","2027-01-03","2027-01-07"] -> "1.–3., 7." */
export function compactDays(dates: ISODate[]): string {
  const nums = [...dates].sort().map((d) => Number(d.slice(8)));
  const parts: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    parts.push(j > i ? `${nums[i]}.–${nums[j]}.` : `${nums[i]}.`);
    i = j;
  }
  return parts.join(", ");
}
