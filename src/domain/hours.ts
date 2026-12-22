import type { AppData, Assignment, Employee, ISODate, Minutes, MonthKey, Settings, Wish } from "./types";
import { addMonths, daysOfMonth, monthOf, weekdayOf } from "./time";
import { wishApplies } from "./wishes";
import { holidayOn } from "./holidays";

/** Unpaid break for a shift: the largest matching break rule. */
export function breakMinutes(start: Minutes, end: Minutes, settings: Settings): number {
  const length = end - start;
  let result = 0;
  for (const rule of settings.breakRules) {
    if (length > rule.overMinutes) result = Math.max(result, rule.breakMinutes);
  }
  return result;
}

/** Paid working time of a shift in minutes (shift length minus unpaid break). */
export function paidMinutes(shift: { start: Minutes; end: Minutes }, settings: Settings): number {
  const length = shift.end - shift.start;
  if (length <= 0) return 0;
  return length - breakMinutes(shift.start, shift.end, settings);
}

/** How many times worked time on this date counts: Sundays and public holidays count extra. */
export function creditFactor(settings: Settings, date: ISODate): number {
  return weekdayOf(date) === 0 || holidayOn(date) ? settings.sundayHolidayFactor : 1;
}

/** Worked time of a shift as it counts towards the monthly hours (incl. Sunday/holiday factor). */
export function creditedMinutes(shift: { date: ISODate; start: Minutes; end: Minutes }, settings: Settings): number {
  return paidMinutes(shift, settings) * creditFactor(settings, shift.date);
}

/** Hours credited per absence day (Urlaub/Krank): monthly hours / divisor, e.g. 174 / 26 = 6,69. */
export function averageDailyHours(emp: Employee, settings: Settings): number {
  return settings.absenceDivisor > 0 ? emp.monthlyHours / settings.absenceDivisor : 0;
}

export type AbsenceKind = "vacation" | "sick";

export function absenceOn(wishes: Wish[], employeeId: string, date: ISODate): AbsenceKind | null {
  for (const w of wishes) {
    if (w.employeeId === employeeId && (w.kind === "vacation" || w.kind === "sick") && wishApplies(w, date)) {
      return w.kind;
    }
  }
  return null;
}

export interface MonthAccount {
  /** Contract hours (Soll). */
  target: number;
  workedHours: number;
  /** Extra hours credited for Sunday/holiday work (worked hours × (factor − 1)). */
  bonusHours: number;
  absenceDays: number;
  absenceHours: number;
  /** Worked + Sunday/holiday bonus + absence credit (Ist). */
  credited: number;
  /** Ist − Soll for this month. */
  diff: number;
  carryIn: number;
  /** carryIn + diff: what carries into the next month. */
  balance: number;
}

export function monthAccount(
  data: AppData,
  month: MonthKey,
  emp: Employee,
  assignments: Assignment[] = data.months[month]?.assignments ?? [],
): MonthAccount {
  const { settings } = data;
  let workedMinutes = 0;
  let creditedWorkMinutes = 0;
  for (const a of assignments) {
    if (a.employeeId !== emp.id || monthOf(a.date) !== month) continue;
    workedMinutes += paidMinutes(a, settings);
    creditedWorkMinutes += creditedMinutes(a, settings);
  }
  let absenceDays = 0;
  for (const date of daysOfMonth(month)) {
    if (settings.absenceCreditWeekdays.includes(weekdayOf(date)) && absenceOn(data.wishes, emp.id, date)) {
      absenceDays++;
    }
  }
  const workedHours = workedMinutes / 60;
  const bonusHours = (creditedWorkMinutes - workedMinutes) / 60;
  const absenceHours = absenceDays * averageDailyHours(emp, settings);
  const credited = workedHours + bonusHours + absenceHours;
  const diff = credited - emp.monthlyHours;
  const carry = carryIn(data, month, emp);
  return {
    target: emp.monthlyHours,
    workedHours,
    bonusHours,
    absenceDays,
    absenceHours,
    credited,
    diff,
    carryIn: carry,
    balance: carry + diff,
  };
}

/**
 * Balance carried into a month: an explicit value on the month wins; otherwise the
 * previous month's closing balance (if closed) or its current balance (if planned);
 * otherwise the employee's opening balance.
 */
export function carryIn(data: AppData, month: MonthKey, emp: Employee): number {
  const plan = data.months[month];
  if (plan && emp.id in plan.carryIn) return plan.carryIn[emp.id];
  const prevKey = addMonths(month, -1);
  const prev = data.months[prevKey];
  if (!prev) return emp.openingBalance;
  if (prev.closed && emp.id in prev.closingBalance) return prev.closingBalance[emp.id];
  return monthAccount(data, prevKey, emp).balance;
}
