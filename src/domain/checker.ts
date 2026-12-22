// The rule checker. It knows nothing about how a plan was made (scheduler, drag & drop
// or AI) – it only looks at the result and reports every broken rule.

import type { AppData, Assignment, Employee, ISODate, Minutes, MonthKey, Wish } from "./types";
import { dayInfo, shiftType, type DayInfo } from "./calendar";
import { absenceOn, averageDailyHours, creditedMinutes, paidMinutes } from "./hours";
import { addDays, addMonths, daysOfMonth, monthOf } from "./time";
import { isHard, wishApplies, wishedShift } from "./wishes";
import { fitsFixedTimes, hasFixedTimes } from "./availability";

export type Severity = "error" | "warning";

export type ViolationCode =
  | "NO_OPENER"
  | "NO_CLOSER"
  | "COVERAGE_GAP"
  | "HANDOVER"
  | "TOO_MANY_STAFF"
  | "ALONE_TOO_LONG"
  | "UNDERSTAFFED"
  | "UNTRAINED_SHIFT"
  | "SHIFT_ON_CLOSED_DAY"
  | "DOUBLE_SHIFT"
  | "SHIFT_INVALID"
  | "MAX_DAILY_WORK"
  | "MIN_REST"
  | "MAX_CONSECUTIVE"
  | "ABSENCE_CONFLICT"
  | "WISH_OFF"
  | "WISH_TIME"
  | "WISH_WORK"
  | "WISH_SHIFT"
  | "FIXED_TIMES"
  | "HOURS_RANGE"
  | "NO_BUDDY";

export interface Violation {
  code: ViolationCode;
  severity: Severity;
  date?: ISODate;
  employeeId?: string;
  wishId?: string;
  /** Measured value: minutes, hours, people or days depending on the code. */
  amount?: number;
  /** The limit that was broken, same unit as amount. */
  limit?: number;
  from?: Minutes;
  to?: Minutes;
}

export interface CheckContext {
  data: AppData;
  month: MonthKey;
  days: DayInfo[];
  empById: Map<string, Employee>;
  /** Employees that are checked: active ones plus anyone with shifts this month. */
  employees: Employee[];
  wishesByEmp: Map<string, Wish[]>;
  /** Absence hours credited this month, per employee. */
  absenceHours: Map<string, number>;
  /** Shifts of the days just before the month (rest time / consecutive days), per employee. */
  historyByEmp: Map<string, Assignment[]>;
  /** Dates from a few days before the month to its last day, for rest / streak checks. */
  window: ISODate[];
  windowIndex: Map<ISODate, number>;
  /** Index of the month's first day in `window`. */
  monthOffset: number;
}

export function buildContext(data: AppData, month: MonthKey, assignments: Assignment[]): CheckContext {
  const days = daysOfMonth(month).map((d) => dayInfo(data, d));
  const empById = new Map(data.employees.map((e) => [e.id, e]));
  const withShifts = new Set(assignments.map((a) => a.employeeId));
  const employees = data.employees.filter((e) => e.active || withShifts.has(e.id));

  const wishesByEmp = new Map<string, Wish[]>();
  for (const w of data.wishes) {
    const list = wishesByEmp.get(w.employeeId) ?? [];
    list.push(w);
    wishesByEmp.set(w.employeeId, list);
  }

  const absenceHours = new Map<string, number>();
  for (const e of employees) {
    let n = 0;
    for (const d of days) {
      if (data.settings.absenceCreditWeekdays.includes(d.weekday) && absenceOn(data.wishes, e.id, d.date)) n++;
    }
    absenceHours.set(e.id, n * averageDailyHours(e, data.settings));
  }

  const first = days[0].date;
  const monthOffset = data.settings.maxConsecutiveDays + 1;
  const lookback = addDays(first, -monthOffset);
  const window = [...Array.from({ length: monthOffset }, (_, i) => addDays(lookback, i)), ...days.map((d) => d.date)];
  const windowIndex = new Map(window.map((d, i) => [d, i]));
  const history = (data.months[addMonths(month, -1)]?.assignments ?? []).filter((a) => a.date >= lookback && a.date < first);
  const historyByEmp = groupBy(history, (a) => a.employeeId);

  return { data, month, days, empById, employees, wishesByEmp, absenceHours, historyByEmp, window, windowIndex, monthOffset };
}

// ---------------------------------------------------------------------------
// Day rules: staffing of the shop on one day
// ---------------------------------------------------------------------------

export function checkDay(ctx: CheckContext, day: DayInfo, shifts: Assignment[]): Violation[] {
  const out: Violation[] = [];
  const s = ctx.data.settings;
  const date = day.date;
  const valid = shifts.filter((a) => a.end > a.start && ctx.empById.has(a.employeeId));

  if (!day.hours) {
    for (const a of valid) out.push({ code: "SHIFT_ON_CLOSED_DAY", severity: "warning", date, employeeId: a.employeeId });
    return out;
  }
  const { open, close } = day.hours;
  const kind = (a: Assignment) => ctx.empById.get(a.employeeId)!.kind;
  // Trained regular staff: they open, close, cover the shop and count towards the daily cap.
  const regular = valid.filter((a) => isFullStaff(ctx.empById.get(a.employeeId)!));

  const regularPeople = new Set(regular.map((a) => a.employeeId)).size;
  if (regularPeople > s.maxRegularStaffPerDay) {
    out.push({ code: "TOO_MANY_STAFF", severity: "error", date, amount: regularPeople, limit: s.maxRegularStaffPerDay });
  }

  const hasOpener = regular.some((a) => ctx.empById.get(a.employeeId)!.canOpen && a.start <= day.coverStart && a.end > day.coverStart);
  if (!hasOpener) out.push({ code: "NO_OPENER", severity: "error", date, from: day.coverStart });
  const hasCloser = regular.some((a) => ctx.empById.get(a.employeeId)!.canClose && a.end >= day.coverEnd && a.start < day.coverEnd);
  if (!hasCloser) out.push({ code: "NO_CLOSER", severity: "error", date, to: day.coverEnd });

  for (const gap of uncovered(regular, open, close)) {
    out.push({ code: "COVERAGE_GAP", severity: "error", date, from: gap.from, to: gap.to, amount: gap.to - gap.from });
  }

  // Whoever leaves while the shop is open must hand over to someone who has been there a while.
  for (const leaving of regular) {
    if (leaving.end <= open || leaving.end >= close) continue;
    const present = regular.filter((t) => t !== leaving && t.employeeId !== leaving.employeeId && t.start <= leaving.end && t.end > leaving.end);
    if (present.length === 0) continue; // reported as a coverage gap
    const overlap = Math.max(...present.map((t) => leaving.end - Math.max(t.start, leaving.start)));
    if (overlap < s.minHandoverMinutes) {
      out.push({ code: "HANDOVER", severity: "error", date, employeeId: leaving.employeeId, amount: overlap, limit: s.minHandoverMinutes, to: leaving.end });
    }
  }

  for (const stretch of aloneStretches(valid, day.coverStart, day.coverEnd)) {
    if (stretch.to - stretch.from > s.maxAloneMinutes && regular.includes(stretch.shift)) {
      out.push({
        code: "ALONE_TOO_LONG", severity: "warning", date, employeeId: stretch.shift.employeeId,
        from: stretch.from, to: stretch.to, amount: stretch.to - stretch.from, limit: s.maxAloneMinutes,
      });
    }
  }

  // Untrained people on an opening/closing shift: fine for training next to someone trained,
  // but worth a look (if nobody trained is there, NO_OPENER/NO_CLOSER is reported as well).
  for (const a of valid) {
    const emp = ctx.empById.get(a.employeeId)!;
    if (emp.kind === "student") continue;
    const type = shiftType(a, day);
    if ((type === "early" && !emp.canOpen) || (type === "late" && !emp.canClose)) {
      out.push({ code: "UNTRAINED_SHIFT", severity: "warning", date, employeeId: a.employeeId, from: a.start, to: a.end, amount: type === "early" ? 0 : 1 });
    }
  }

  // Buddy system: someone in training always has a trained colleague with them.
  for (const a of valid) {
    if (!ctx.empById.get(a.employeeId)!.inTraining) continue;
    const buddies = regular.filter((b) => b.employeeId !== a.employeeId);
    const gaps = uncovered(buddies, a.start, a.end);
    if (gaps.length > 0) {
      out.push({
        code: "NO_BUDDY", severity: "error", date, employeeId: a.employeeId,
        from: gaps[0].from, to: gaps[gaps.length - 1].to, amount: gaps.reduce((n, g) => n + g.to - g.from, 0),
      });
    }
  }

  const staffed = new Set(valid.filter((a) => kind(a) !== "student").map((a) => a.employeeId)).size;
  const target = s.targetStaffPerWeekday[day.weekday] ?? 0;
  if (staffed < target) out.push({ code: "UNDERSTAFFED", severity: "warning", date, amount: staffed, limit: target });

  return out;
}

/** Trained regular staff, as opposed to students and staff still in training. */
export function isFullStaff(emp: Employee): boolean {
  return emp.kind === "regular" && !emp.inTraining;
}

/** Stretches within [from, to) where nobody from `shifts` is present. */
export function uncovered(shifts: { start: Minutes; end: Minutes }[], from: Minutes, to: Minutes): { from: Minutes; to: Minutes }[] {
  const sorted = [...shifts].sort((a, b) => a.start - b.start);
  const gaps: { from: Minutes; to: Minutes }[] = [];
  let cursor = from;
  for (const a of sorted) {
    if (a.end <= cursor) continue;
    if (a.start > cursor) gaps.push({ from: cursor, to: Math.min(a.start, to) });
    cursor = Math.max(cursor, a.end);
    if (cursor >= to) break;
  }
  if (cursor < to) gaps.push({ from: cursor, to });
  return gaps.filter((g) => g.to > g.from);
}

/** Maximal stretches within [from, to) where exactly one person is present. */
export function aloneStretches(shifts: Assignment[], from: Minutes, to: Minutes): { shift: Assignment; from: Minutes; to: Minutes }[] {
  const points = new Set<Minutes>([from, to]);
  for (const a of shifts) {
    if (a.start > from && a.start < to) points.add(a.start);
    if (a.end > from && a.end < to) points.add(a.end);
  }
  const cuts = [...points].sort((a, b) => a - b);
  const result: { shift: Assignment; from: Minutes; to: Minutes }[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const segFrom = cuts[i];
    const segTo = cuts[i + 1];
    const present = shifts.filter((a) => a.start <= segFrom && a.end >= segTo);
    const people = new Set(present.map((a) => a.employeeId));
    if (people.size !== 1) continue;
    const last = result[result.length - 1];
    if (last && last.to === segFrom && last.shift.employeeId === present[0].employeeId) last.to = segTo;
    else result.push({ shift: present[0], from: segFrom, to: segTo });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Employee rules: working-time law, wishes and monthly hours for one person
// ---------------------------------------------------------------------------

export function checkEmployee(ctx: CheckContext, emp: Employee, shifts: Assignment[]): Violation[] {
  const out: Violation[] = [];
  const s = ctx.data.settings;
  const employeeId = emp.id;
  const byDate = groupBy(shifts, (a) => a.date);

  let creditedWork = 0;
  for (const [date, list] of byDate) {
    if (list.length > 1) out.push({ code: "DOUBLE_SHIFT", severity: "error", date, employeeId });
    let dayMinutes = 0;
    for (const a of list) {
      if (a.end <= a.start || a.start < 0 || a.end > 24 * 60) {
        out.push({ code: "SHIFT_INVALID", severity: "error", date, employeeId });
      }
      dayMinutes += paidMinutes(a, s);
      creditedWork += creditedMinutes(a, s);
    }
    if (dayMinutes > s.maxDailyWorkMinutes) {
      out.push({ code: "MAX_DAILY_WORK", severity: "error", date, employeeId, amount: dayMinutes, limit: s.maxDailyWorkMinutes });
    }
  }

  const wishes = ctx.wishesByEmp.get(employeeId) ?? [];
  if (wishes.length > 0) {
    for (const day of ctx.days) {
      const date = day.date;
      const list = byDate.get(date) ?? [];
      for (const w of wishes) {
        if (!wishApplies(w, date)) continue;
        const severity: Severity = isHard(w) ? "error" : "warning";
        const base = { severity, date, employeeId, wishId: w.id };
        if ((w.kind === "vacation" || w.kind === "sick") && list.length > 0) out.push({ ...base, code: "ABSENCE_CONFLICT", severity: "error" });
        else if (w.kind === "off" && list.length > 0) out.push({ ...base, code: "WISH_OFF" });
        else if (w.kind === "notBefore" && w.time !== null && list.some((a) => a.start < w.time!)) out.push({ ...base, code: "WISH_TIME" });
        else if (w.kind === "notAfter" && w.time !== null && list.some((a) => a.end > w.time!)) out.push({ ...base, code: "WISH_TIME" });
        else if (w.kind === "wantsWork" && list.length === 0) out.push({ ...base, code: "WISH_WORK" });
        const wanted = wishedShift(w.kind);
        if (!wanted || !day.hours) continue;
        // For a single day the wish means "this shift on that day"; in a longer period days off are fine.
        const missing = w.from === w.to && list.length === 0 && !absenceOn(wishes, employeeId, date);
        if (missing || list.some((a) => shiftType(a, day) !== wanted)) out.push({ ...base, code: "WISH_SHIFT" });
      }
    }
  }

  if (hasFixedTimes(emp)) {
    for (const day of ctx.days) {
      const outside = (byDate.get(day.date) ?? []).find((a) => !fitsFixedTimes(emp, a, day));
      if (outside) out.push({ code: "FIXED_TIMES", severity: "error", date: day.date, employeeId, from: outside.start, to: outside.end });
    }
  }

  // Rest time and consecutive days also look at the end of the previous month.
  const n = ctx.window.length;
  const spanStart = new Array<number>(n).fill(-1);
  const spanEnd = new Array<number>(n).fill(-1);
  const mark = (a: Assignment) => {
    const i = ctx.windowIndex.get(a.date);
    if (i === undefined || a.end <= a.start) return;
    if (spanStart[i] < 0) {
      spanStart[i] = a.start;
      spanEnd[i] = a.end;
    } else {
      spanStart[i] = Math.min(spanStart[i], a.start);
      spanEnd[i] = Math.max(spanEnd[i], a.end);
    }
  };
  for (const a of ctx.historyByEmp.get(employeeId) ?? []) mark(a);
  for (const a of shifts) mark(a);

  const offset = ctx.monthOffset;
  let streak = 0;
  for (let i = offset - s.maxConsecutiveDays; i < n; i++) {
    if (i < 0) continue;
    if (i >= offset && spanStart[i] >= 0 && spanStart[i - 1] >= 0) {
      const rest = 24 * 60 - spanEnd[i - 1] + spanStart[i];
      if (rest < s.minRestMinutes) {
        out.push({ code: "MIN_REST", severity: "error", date: ctx.window[i], employeeId, amount: rest, limit: s.minRestMinutes });
      }
    }
    streak = spanStart[i] >= 0 ? streak + 1 : 0;
    if (streak === s.maxConsecutiveDays + 1 && i >= offset) {
      out.push({ code: "MAX_CONSECUTIVE", severity: "error", date: ctx.window[i], employeeId, amount: streak, limit: s.maxConsecutiveDays });
    }
  }

  const credited = creditedWork / 60 + (ctx.absenceHours.get(employeeId) ?? 0);
  const diff = credited - emp.monthlyHours;
  if (Math.abs(diff) > s.hoursToleranceHours + 1e-9) {
    out.push({ code: "HOURS_RANGE", severity: "error", employeeId, amount: diff, limit: s.hoursToleranceHours });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Whole month
// ---------------------------------------------------------------------------

export interface CheckResult {
  violations: Violation[];
  errors: number;
  warnings: number;
}

export function checkMonth(data: AppData, month: MonthKey, assignments = data.months[month]?.assignments ?? []): CheckResult {
  const inMonth = assignments.filter((a) => monthOf(a.date) === month);
  const ctx = buildContext(data, month, inMonth);
  const byDate = groupBy(inMonth, (a) => a.date);
  const byEmp = groupBy(inMonth, (a) => a.employeeId);

  const violations: Violation[] = [];
  for (const day of ctx.days) violations.push(...checkDay(ctx, day, byDate.get(day.date) ?? []));
  for (const emp of ctx.employees) violations.push(...checkEmployee(ctx, emp, byEmp.get(emp.id) ?? []));

  violations.sort((a, b) =>
    (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1) ||
    (a.date ?? "9999").localeCompare(b.date ?? "9999") ||
    (a.from ?? 0) - (b.from ?? 0));
  const errors = violations.filter((v) => v.severity === "error").length;
  return { violations, errors, warnings: violations.length - errors };
}

export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}
