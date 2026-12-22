// Core data model. Everything the app knows lives in one AppData object,
// which is also exactly what is written to the data file on disk.

/** Calendar date as "YYYY-MM-DD". */
export type ISODate = string;
/** Month as "YYYY-MM". */
export type MonthKey = string;
/** Minutes since midnight, e.g. 20:30 -> 1230. */
export type Minutes = number;
/** 0 = Sunday … 6 = Saturday (same as JavaScript's Date#getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface OpeningHours {
  open: Minutes;
  close: Minutes;
}

/**
 * regular  = Stammkraft: counts for opening/closing, coverage and the daily staff cap
 *            (unless still in training, see Employee.inTraining).
 * student  = Werkstudent: short support shifts, not in the daily cap.
 */
export type EmployeeKind = "regular" | "student";

/** Which kind of shift someone mainly wants to work. */
export type ShiftPreference = "none" | "early" | "mid" | "late";

/** Shift type on a given day: early = there for opening prep, late = there for closing duties. */
export type ShiftType = "early" | "mid" | "late";

/** When someone with fixed working times can work on a weekday (see availability.ts). */
export interface FixedTime {
  weekday: Weekday;
  /** any = all day, hours = between start and end, otherwise only that kind of shift. */
  shift: "any" | "hours" | ShiftType;
  /** Only used for "hours". */
  start: Minutes;
  end: Minutes;
}

export interface Employee {
  id: string;
  name: string;
  /** Short label for the plan header, e.g. "AB". */
  short: string;
  kind: EmployeeKind;
  /** Contract hours per month (Soll). */
  monthlyHours: number;
  /**
   * Trained for opening (Früh) / closing (Spät). Only trained people are planned on those
   * shifts, and only trained regular staff count as the day's opener/closer.
   * Trainees can be trained too (they then work early/late alongside regular staff).
   */
  canOpen: boolean;
  canClose: boolean;
  /**
   * Regular staff still in training (buddy system): always works next to a trained
   * colleague, never counts as opener/closer or for coverage, and not in the daily cap.
   */
  inTraining: boolean;
  /** Mainly early, middle or late shifts, or no preference – the scheduler follows it where it can. */
  preference: ShiftPreference;
  /** Shift templates the scheduler may use for this person; empty = all suitable ones. */
  allowedTemplateIds: string[];
  /** Only works at these times, at most one entry per weekday; empty = no limit. */
  fixedTimes: FixedTime[];
  /** Hour balance carried in before the first month planned with this tool. */
  openingBalance: number;
  /** Vacation days per year, counted on the weekdays absences are credited; 0 = not entered. */
  vacationDays: number;
  active: boolean;
}

/**
 * A preset shift. Start/end can be pinned to the day's opening hours, so that
 * "Früh" is 6–15 on weekdays, 7–15 on Sundays and adapts to holiday hours.
 */
export interface ShiftTemplate {
  id: string;
  name: string;
  /** Fixed start, used when startAtOpening is false. */
  start: Minutes;
  /** Fixed end, used when endAtClosing is false. */
  end: Minutes;
  /** Start = opening time − opener lead time (prep). */
  startAtOpening: boolean;
  /** End = closing time + closer trail time (closing duties). */
  endAtClosing: boolean;
  /** Intended for working students (short support shifts). */
  forStudents: boolean;
}

export interface Assignment {
  id: string;
  employeeId: string;
  date: ISODate;
  start: Minutes;
  end: Minutes;
  templateId: string | null;
  /** Locked shifts are kept as-is when the scheduler re-plans. */
  locked: boolean;
}

/**
 * off       = Frei (day off request)
 * vacation  = Urlaub (absence, credited with average daily hours)
 * sick      = Krank (absence, credited with average daily hours)
 * notBefore = may not start before `time`
 * notAfter  = may not work after `time` (e.g. "no evenings")
 * wantsWork = would like to work that day
 * earlyShift / midShift / lateShift = only that kind of shift when working in this period;
 *             for a single day it also means working that day
 */
export type WishKind = "off" | "vacation" | "sick" | "notBefore" | "notAfter" | "wantsWork" | "earlyShift" | "midShift" | "lateShift";

export interface Wish {
  id: string;
  employeeId: string;
  from: ISODate;
  to: ISODate;
  kind: WishKind;
  /** Only for notBefore / notAfter. */
  time: Minutes | null;
  /** Hard wishes are errors when broken, soft ones only warnings. Absences are always hard. */
  hard: boolean;
  /** Restrict a date range to certain weekdays; empty = every day. */
  weekdays: Weekday[];
  note: string;
}

/** A one-off day with special hours, e.g. Heiligabend. hours = null means closed. */
export interface SpecialDay {
  date: ISODate;
  name: string;
  hours: OpeningHours | null;
}

export interface BreakRule {
  /** Applies when the shift is longer than this many minutes. */
  overMinutes: number;
  breakMinutes: number;
}

export interface Settings {
  /** Index = weekday (0 = Sunday). null = closed. */
  openingHours: (OpeningHours | null)[];
  /** Opening hours per public holiday id; missing id = use Sunday hours; null = closed. */
  holidayHours: Record<string, OpeningHours | null>;
  openerLeadMinutes: number;
  closerTrailMinutes: number;
  minHandoverMinutes: number;
  /** Soft: nobody should be alone longer than this. */
  maxAloneMinutes: number;
  /** Hard: max regular staff per day (staff in training and students do not count). */
  maxRegularStaffPerDay: number;
  /** Soft: desired staff per weekday, students not counted (index 0 = Sunday). */
  targetStaffPerWeekday: number[];
  /** Hard: allowed deviation of the month's hours from the contract hours. */
  hoursToleranceHours: number;
  /** Average daily hours for absences = monthly hours / this divisor. */
  absenceDivisor: number;
  /** Weekdays on which an absence (Urlaub/Krank) is credited. */
  absenceCreditWeekdays: Weekday[];
  /**
   * Hours worked on Sundays and public holidays count this many times towards the
   * monthly hours (1.5: a 6 h shift counts as 9 h). Salaries stay the same.
   */
  sundayHolidayFactor: number;
  /** Unpaid breaks, the largest matching rule applies. */
  breakRules: BreakRule[];
  maxDailyWorkMinutes: number;
  minRestMinutes: number;
  maxConsecutiveDays: number;
}

export interface MonthPlan {
  month: MonthKey;
  assignments: Assignment[];
  /** Balance carried in per employee (hours); missing = derived from previous month / opening balance. */
  carryIn: Record<string, number>;
  /** Set by "Monat abschließen": the month is frozen and its balances carry over. */
  closed: boolean;
  closingBalance: Record<string, number>;
}

/** Encrypted content (see storage/vault.ts), all fields base64. */
export interface EncryptedData {
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

export interface AppData {
  format: "dienstplaner";
  version: number;
  shopName: string;
  settings: Settings;
  templates: ShiftTemplate[];
  employees: Employee[];
  wishes: Wish[];
  specialDays: SpecialDay[];
  months: Record<MonthKey, MonthPlan>;
  /** Salaries and cost settings, encrypted with the manager's password; null = not set up. */
  costVault: EncryptedData | null;
}
