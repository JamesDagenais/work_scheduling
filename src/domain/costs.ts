// Personnel costs for business decisions: what the team costs, how many hours the shop
// needs at least under its own rules, and what changing those rules would save.
// Everyone is paid a fixed monthly salary, so fewer needed hours only turn into money
// once contract hours change – the cost view says so next to every saving.

import type { AppData, Assignment, Employee, ISODate, Minutes, MonthKey, OpeningHours, ShiftTemplate, Weekday } from "./types";
import { buildContext, checkDay, type CheckContext, type Violation } from "./checker";
import { dayInfo, resolveTemplate, type DayInfo } from "./calendar";
import { creditFactor, monthAccount, paidMinutes } from "./hours";
import { newEmployee } from "./defaults";
import { daysOfMonth, monthOf, weekdayOf } from "./time";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Salaries and employer contributions
// ---------------------------------------------------------------------------

/** Employer contributions on top of the gross salary, in percent. */
export interface CostRates {
  regular: number;
  minijob: number;
  student: number;
}

/** Confidential cost data; stored encrypted in the data file (storage/vault.ts). */
export interface CostData {
  /** Gross monthly salary in euros, per employee id. */
  salaries: Record<string, number>;
  rates: CostRates;
  /** Salaries up to this amount are Minijobs (flat employer contributions). */
  minijobLimit: number;
}

/** Usual German rates; 633 € is the Minijob limit from January 2027. */
export function defaultCostData(): CostData {
  return { salaries: {}, rates: { regular: 21, minijob: 31, student: 10 }, minijobLimit: 633 };
}

/** Accepts decrypted content from any app version and fills in defaults. */
export function normalizeCostData(raw: unknown): CostData {
  const base = defaultCostData();
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<CostData>;
  const salaries: Record<string, number> = {};
  for (const [id, value] of Object.entries(input.salaries ?? {})) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) salaries[id] = value;
  }
  return {
    salaries,
    rates: { ...base.rates, ...(input.rates ?? {}) },
    minijobLimit: typeof input.minijobLimit === "number" ? input.minijobLimit : base.minijobLimit,
  };
}

export type PayCategory = "regular" | "minijob" | "student";

export const PAY_CATEGORY_LABELS: Record<PayCategory, string> = {
  regular: "Teil-/Vollzeit",
  minijob: "Minijob",
  student: "Werkstudent",
};

/** Up to the Minijob limit it is a Minijob, whatever the person's type. */
export function payCategory(emp: Employee, salary: number, costs: CostData): PayCategory {
  if (salary > 0 && salary <= costs.minijobLimit) return "minijob";
  return emp.kind === "student" ? "student" : "regular";
}

export interface PersonCost {
  employee: Employee;
  /** Gross monthly salary; null = not entered yet. */
  salary: number | null;
  category: PayCategory;
  /** Employer contributions in percent. */
  rate: number;
  /** Salary + employer contributions per month. */
  monthlyCost: number;
  /** Monthly cost per contract hour. */
  hourlyCost: number;
}

export function personCost(emp: Employee, costs: CostData): PersonCost {
  const salary = emp.id in costs.salaries ? costs.salaries[emp.id] : null;
  const category = payCategory(emp, salary ?? 0, costs);
  const rate = costs.rates[category];
  const monthlyCost = (salary ?? 0) * (1 + rate / 100);
  return { employee: emp, salary, category, rate, monthlyCost, hourlyCost: emp.monthlyHours > 0 ? monthlyCost / emp.monthlyHours : 0 };
}

// ---------------------------------------------------------------------------
// One month in euros
// ---------------------------------------------------------------------------

export interface WeekdayCost {
  weekday: Weekday;
  /** Days the shop is open on this weekday in the month. */
  openDays: number;
  /** Planned hours as they count (Sunday/holiday credit included). */
  hours: number;
  cost: number;
}

export interface CostOverview {
  people: PersonCost[];
  /** People without a salary: their costs are missing from every total. */
  missing: Employee[];
  /** Fixed monthly personnel cost: salaries + employer contributions. */
  total: number;
  /** Contract hours of everyone with a salary. */
  paidHours: number;
  /** Average cost of one contract hour (total / paidHours). */
  hourlyCost: number;
  /** Where the fixed cost goes: planned shifts (incl. Sunday/holiday credit) … */
  shifts: number;
  /** … the part of it that comes from the Sunday/holiday credit … */
  bonus: number;
  /** … vacation and sick days … */
  absences: number;
  /** … and the rest: paid but not planned (positive) or planned beyond the contract (negative = overtime). */
  rest: number;
  /** Planned hours of everyone as they count (Sunday/holiday credit included). */
  plannedHours: number;
  /** Hours the shop is open this month. */
  openHours: number;
  /** Monday first. */
  byWeekday: WeekdayCost[];
}

export const WEEK_MON_FIRST: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export function costOverview(data: AppData, month: MonthKey, costs: CostData, employees: Employee[]): CostOverview {
  const people = employees.map((e) => personCost(e, costs));
  const withSalary = people.filter((p) => p.salary !== null);
  const total = sum(withSalary.map((p) => p.monthlyCost));
  const paidHours = sum(withSalary.map((p) => p.employee.monthlyHours));
  const hourly = new Map(withSalary.map((p) => [p.employee.id, p.hourlyCost]));
  const byWeekday = new Map<Weekday, WeekdayCost>(WEEK_MON_FIRST.map((weekday) => [weekday, { weekday, openDays: 0, hours: 0, cost: 0 }]));

  let shifts = 0;
  let bonus = 0;
  let plannedHours = 0;
  const assignments = (data.months[month]?.assignments ?? []).filter((a) => monthOf(a.date) === month);
  for (const a of assignments) {
    const paid = paidMinutes(a, data.settings) / 60;
    const credited = paid * creditFactor(data.settings, a.date);
    plannedHours += credited;
    const rate = hourly.get(a.employeeId);
    if (rate === undefined) continue;
    shifts += credited * rate;
    bonus += (credited - paid) * rate;
    const w = byWeekday.get(weekdayOf(a.date))!;
    w.hours += credited;
    w.cost += credited * rate;
  }

  let absences = 0;
  for (const p of withSalary) absences += monthAccount(data, month, p.employee).absenceHours * p.hourlyCost;

  let openHours = 0;
  for (const date of daysOfMonth(month)) {
    const day = dayInfo(data, date);
    if (!day.hours) continue;
    openHours += (day.hours.close - day.hours.open) / 60;
    byWeekday.get(day.weekday)!.openDays++;
  }

  return {
    people,
    missing: people.filter((p) => p.salary === null).map((p) => p.employee),
    total,
    paidHours,
    hourlyCost: paidHours > 0 ? total / paidHours : 0,
    shifts,
    bonus,
    absences,
    rest: total - shifts - absences,
    plannedHours,
    openHours,
    byWeekday: [...byWeekday.values()],
  };
}

// ---------------------------------------------------------------------------
// Minimum need: the fewest hours that meet every staffing rule
// ---------------------------------------------------------------------------

export interface NeedShift {
  templateId: string;
  start: Minutes;
  end: Minutes;
}

export interface DayNeed {
  date: ISODate;
  /** Cheapest set of template shifts that meets the day's rules; empty on closed days. */
  shifts: NeedShift[];
  paidHours: number;
  /** Paid hours × Sunday/holiday factor: what the day uses of the contract hours. */
  creditedHours: number;
  /** Rules the templates cannot meet (e.g. a staffing target above the daily maximum). */
  problems: Violation[];
}

export interface Need {
  days: DayNeed[];
  paidHours: number;
  creditedHours: number;
}

/** Days with the same hours and target have the same minimum; reused within one calculation. */
type DayCache = Map<string, { shifts: NeedShift[]; minutes: number; problems: Violation[] }>;

/** Fully trained regular staff for the search, so only the shop's rules matter (not wishes or vacation). */
const VIRTUAL_STAFF = 8;

function virtualTeam(data: AppData): AppData {
  const employees = Array.from({ length: VIRTUAL_STAFF }, (_, i) => newEmployee(`need${i}`, `need${i}`, "regular", 0));
  return { ...data, employees, wishes: [], months: {} };
}

/**
 * The minimum the shop needs in a month: per open day the cheapest combination of shift
 * templates (students' templates excluded) that meets opening, closing, coverage, handover,
 * the daily maximum, the time someone may be alone and the staffing target.
 */
export function monthNeed(data: AppData, month: MonthKey, cache: DayCache = new Map()): Need {
  const team = virtualTeam(data);
  const ctx = buildContext(team, month, []);
  const days = ctx.days.map((day): DayNeed => {
    const best = cheapestDay(team, ctx, day, cache);
    const paidHours = best.minutes / 60;
    return {
      date: day.date,
      shifts: best.shifts,
      paidHours,
      creditedHours: paidHours * creditFactor(data.settings, day.date),
      problems: best.problems.map((p) => ({ ...p, date: day.date })),
    };
  });
  return { days, paidHours: sum(days.map((d) => d.paidHours)), creditedHours: sum(days.map((d) => d.creditedHours)) };
}

/** Minimum need of a whole calendar year, in hours as they count. */
export function yearNeed(data: AppData, year: number): number {
  const cache: DayCache = new Map();
  let hours = 0;
  for (let m = 1; m <= 12; m++) hours += monthNeed(data, `${year}-${String(m).padStart(2, "0")}`, cache).creditedHours;
  return hours;
}

function cheapestDay(data: AppData, ctx: CheckContext, day: DayInfo, cache: DayCache) {
  if (!day.hours) return { shifts: [], minutes: 0, problems: [] };
  const target = data.settings.targetStaffPerWeekday[day.weekday] ?? 0;
  const key = [day.hours.open, day.hours.close, day.coverStart, day.coverEnd, target].join("|");
  const hit = cache.get(key);
  if (hit) return hit;

  const options: NeedShift[] = [];
  for (const t of data.templates) {
    if (t.forStudents) continue;
    const times = resolveTemplate(t, day);
    if (times && !options.some((o) => o.start === times.start && o.end === times.end)) options.push({ templateId: t.id, ...times });
  }
  const minutes = options.map((o) => paidMinutes(o, data.settings));
  const maxPeople = Math.min(VIRTUAL_STAFF, Math.max(1, data.settings.maxRegularStaffPerDay));
  const toShifts = (pick: number[]): Assignment[] =>
    pick.map((oi, k) => ({ id: "", employeeId: `need${k}`, date: day.date, ...options[oi], locked: false }));

  // Every combination of up to maxPeople shifts (repeats allowed): a handful of templates and
  // at most a few people per day keep this small. Ranked by rule penalties, then paid time, then people.
  let best = { score: Infinity, minutes: Infinity, pick: [] as number[], problems: checkDay(ctx, day, []) };
  const pick: number[] = [];
  const visit = (from: number, used: number) => {
    if (pick.length > 0) {
      const problems = checkDay(ctx, day, toShifts(pick));
      const score = sum(problems.map((p) => (p.severity === "error" ? 10 : 1)));
      const better = score < best.score
        || (score === best.score && (used < best.minutes || (used === best.minutes && pick.length < best.pick.length)));
      if (better) best = { score, minutes: used, pick: [...pick], problems };
    }
    if (pick.length === maxPeople) return;
    for (let oi = from; oi < options.length; oi++) {
      // once the rules are met, more shifts can only cost more
      if (best.score === 0 && used + minutes[oi] > best.minutes) continue;
      pick.push(oi);
      visit(oi, used + minutes[oi]);
      pick.pop();
    }
  };
  visit(0, 0);

  const result = { shifts: best.pick.map((oi) => options[oi]), minutes: best.pick.length ? best.minutes : 0, problems: best.problems };
  cache.set(key, result);
  return result;
}

// ---------------------------------------------------------------------------
// What-if: the settings a manager can turn, and ready-made saving ideas
// ---------------------------------------------------------------------------

/** Middle shifts: neither tied to opening nor closing, not for students. */
export const isMidTemplate = (t: ShiftTemplate) => !t.startAtOpening && !t.endAtClosing && !t.forStudents;

export interface MidShift {
  id: string;
  name: string;
  start: Minutes;
  end: Minutes;
}

export interface Levers {
  openerLeadMinutes: number;
  closerTrailMinutes: number;
  /** Index = weekday (0 = Sunday); null = closed. */
  openingHours: (OpeningHours | null)[];
  maxRegularStaffPerDay: number;
  targetStaffPerWeekday: number[];
  maxAloneMinutes: number;
  minHandoverMinutes: number;
  midShifts: MidShift[];
}

export function leversOf(data: AppData): Levers {
  const s = data.settings;
  return structuredClone({
    openerLeadMinutes: s.openerLeadMinutes,
    closerTrailMinutes: s.closerTrailMinutes,
    openingHours: s.openingHours,
    maxRegularStaffPerDay: s.maxRegularStaffPerDay,
    targetStaffPerWeekday: s.targetStaffPerWeekday,
    maxAloneMinutes: s.maxAloneMinutes,
    minHandoverMinutes: s.minHandoverMinutes,
    midShifts: data.templates.filter(isMidTemplate).map((t) => ({ id: t.id, name: t.name, start: t.start, end: t.end })),
  });
}

/** Writes the levers into the data, in place (used by "Übernehmen"). */
export function applyLevers(data: AppData, levers: Levers): void {
  const l = structuredClone(levers);
  Object.assign(data.settings, {
    openerLeadMinutes: l.openerLeadMinutes,
    closerTrailMinutes: l.closerTrailMinutes,
    openingHours: l.openingHours,
    maxRegularStaffPerDay: l.maxRegularStaffPerDay,
    targetStaffPerWeekday: l.targetStaffPerWeekday,
    maxAloneMinutes: l.maxAloneMinutes,
    minHandoverMinutes: l.minHandoverMinutes,
  });
  for (const m of l.midShifts) {
    const t = data.templates.find((x) => x.id === m.id);
    if (t) Object.assign(t, { start: m.start, end: m.end });
  }
}

/** A copy of the data with the levers applied, for what-if calculations. */
export function withLevers(data: AppData, levers: Levers): AppData {
  const copy: AppData = { ...data, settings: structuredClone(data.settings), templates: structuredClone(data.templates) };
  applyLevers(copy, levers);
  return copy;
}

export function sameLevers(a: Levers, b: Levers): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
