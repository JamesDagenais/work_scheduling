// Automatic scheduling: a greedy start followed by simulated annealing.
// The cost function is built from the rule checker's own day and employee rules,
// so the scheduler optimises exactly what the checker later verifies.

import type { AppData, Assignment, Employee, ISODate, Minutes, MonthKey, ShiftTemplate, ShiftType } from "./types";
import { buildContext, checkDay, checkEmployee, checkMonth, type CheckContext, type Violation } from "./checker";
import { resolveTemplate, shiftType, type DayInfo } from "./calendar";
import { carryIn, creditFactor } from "./hours";
import { wishApplies, wishedShift } from "./wishes";
import { exactShift, fitsFixedTimes, fixedTimeOn, worksOn } from "./availability";
import { newId } from "./defaults";
import { monthOf } from "./time";

export interface ScheduleOptions {
  /** Same seed + same data = same plan. */
  seed?: number;
  /** Upper bound for the optimisation, in milliseconds. */
  timeLimitMs?: number;
  /** Upper bound for the number of optimisation steps. */
  iterations?: number;
  /** "locked": keep only locked shifts and re-plan the rest; "all": keep every existing shift and only add. */
  keep?: "locked" | "all";
  /**
   * Repair mode: start from the current plan and change as little as possible
   * (every changed cell costs a little), so errors get fixed without re-planning the month.
   */
  repair?: boolean;
}

export interface ScheduleResult {
  assignments: Assignment[];
  errors: number;
  warnings: number;
  iterations: number;
  cost: number;
}

interface Option {
  templateId: string | null;
  start: Minutes;
  end: Minutes;
}

const NONE = -1;
/** Repair mode: the current shift cannot be kept (e.g. it falls on a vacation day). */
const UNAVAILABLE = -2;
/** Repair mode: cost of changing one cell. Far below any error, above most hints. */
const CHANGE_COST = 50;

/** Cost of giving someone a shift against their preference: a middle shift is the smaller miss for early/late people. */
const PREFERENCE_COST = { other: 15, mid: 5 } as const;

/** Penalty per violation; errors are weighted far above warnings. */
function violationCost(v: Violation): number {
  const amount = v.amount ?? 0;
  switch (v.code) {
    case "NO_OPENER":
    case "NO_CLOSER":
    case "ABSENCE_CONFLICT":
      return 2000;
    case "COVERAGE_GAP":
      return 800 + amount * 5;
    case "HANDOVER":
      return 600 + ((v.limit ?? 0) - amount) * 5;
    case "TOO_MANY_STAFF":
      return 1000 * (amount - (v.limit ?? 0));
    case "MAX_DAILY_WORK":
    case "MIN_REST":
    case "MAX_CONSECUTIVE":
    case "DOUBLE_SHIFT":
    case "SHIFT_INVALID":
      return 1000;
    case "HOURS_RANGE":
      return 500 + (Math.abs(amount) - (v.limit ?? 0)) * 40;
    case "WISH_OFF":
    case "WISH_TIME":
    case "WISH_WORK":
    case "WISH_SHIFT":
    case "FIXED_TIMES":
      return v.severity === "error" ? 1500 : 60;
    case "SHIFT_ON_CLOSED_DAY":
      return 300;
    case "ALONE_TOO_LONG":
      return 10 + (amount - (v.limit ?? 0)) * 0.4;
    case "UNDERSTAFFED":
      return 40 * ((v.limit ?? 0) - amount);
    case "UNTRAINED_SHIFT":
      return 200;
    case "NO_BUDDY":
      return 1000 + amount * 2;
  }
}

/** Small seeded random generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function templatesFor(emp: Employee, templates: ShiftTemplate[]): ShiftTemplate[] {
  if (emp.allowedTemplateIds.length > 0) return templates.filter((t) => emp.allowedTemplateIds.includes(t.id));
  return templates.filter((t) => t.forStudents === (emp.kind === "student"));
}

/**
 * Shift times that may be planned for a person on a day, before wishes about free time.
 * `types`: kinds of shift the day is limited to by a binding wish or fixed times.
 */
function timesFor(emp: Employee, day: DayInfo, data: AppData, types: ShiftType[]): Option[] {
  const exact = exactShift(emp, day, data.settings);
  if (exact) return [{ templateId: null, ...exact }].filter((o) => types.every((t) => shiftType(o, day) === t));
  const resolve = (templates: ShiftTemplate[]): Option[] =>
    templates.flatMap((t) => {
      const times = resolveTemplate(t, day);
      return times && fitsFixedTimes(emp, times, day) && types.every((x) => shiftType(times, day) === x) ? [{ templateId: t.id, ...times }] : [];
    });
  const own = resolve(templatesFor(emp, data.templates));
  // The usual shifts of a working student are never early or late: if that is what is asked for, use the others.
  return own.length === 0 && types.length > 0 && emp.allowedTemplateIds.length === 0 ? resolve(data.templates) : own;
}

export function generateSchedule(data: AppData, month: MonthKey, options: ScheduleOptions = {}): ScheduleResult {
  const random = rng(options.seed ?? 1);
  const timeLimit = options.timeLimitMs ?? 4000;
  const maxIterations = options.iterations ?? 150_000;
  const repair = options.repair ?? false;
  const keep = repair ? "locked" : (options.keep ?? "locked");
  const settings = data.settings;

  const existing = (data.months[month]?.assignments ?? []).filter((a) => monthOf(a.date) === month);
  const ctx: CheckContext = buildContext(data, month, existing);
  const days = ctx.days;
  const employees = ctx.employees.filter((e) => e.active);
  const activeIds = new Set(employees.map((e) => e.id));
  // In repair mode, shifts of people who are no longer active stay as they are.
  const fixedShifts = existing.filter((a) => keep === "all" || a.locked || (repair && !activeIds.has(a.employeeId)));
  const fixedOnly = existing.filter((a) => fixedShifts.includes(a) && !employees.some((e) => e.id === a.employeeId));

  // ---- options per cell (employee × day) ----
  const opts: Option[][][] = [];
  const fixed: boolean[][] = [];
  const grid: number[][] = [];
  /** Repair mode: the option index of the current shift per cell. */
  const orig: number[][] = [];
  for (const emp of employees) {
    const wishes = ctx.wishesByEmp.get(emp.id) ?? [];
    const rowOpts: Option[][] = [];
    const rowFixed: boolean[] = [];
    const rowGrid: number[] = [];
    const rowOrig: number[] = [];
    for (const day of days) {
      const own = fixedShifts.filter((a) => a.employeeId === emp.id && a.date === day.date);
      if (own.length > 0) {
        rowOpts.push(own.map((a) => ({ templateId: a.templateId, start: a.start, end: a.end })));
        rowFixed.push(true);
        rowGrid.push(0);
        rowOrig.push(0);
        continue;
      }
      const todays = wishes.filter((w) => wishApplies(w, day.date));
      const blocked = !worksOn(emp, day) || todays.some((w) => w.kind === "vacation" || w.kind === "sick" || (w.kind === "off" && w.hard));
      const cell: Option[] = [];
      if (!blocked && day.hours) {
        const types = todays.flatMap((w) => (w.hard ? (wishedShift(w.kind) ?? []) : []));
        const rule = fixedTimeOn(emp, day.weekday)?.shift;
        if (rule && rule !== "any" && rule !== "hours") types.push(rule);
        for (const times of timesFor(emp, day, data, types)) {
          // Only trained people are planned on opening / closing shifts.
          if (emp.kind !== "student") {
            const type = shiftType(times, day);
            if ((type === "early" && !emp.canOpen) || (type === "late" && !emp.canClose)) continue;
          }
          const breaksHardWish = todays.some((w) => w.hard && w.time !== null &&
            ((w.kind === "notBefore" && times.start < w.time) || (w.kind === "notAfter" && times.end > w.time)));
          if (!breaksHardWish && !cell.some((o) => o.start === times.start && o.end === times.end)) {
            cell.push(times);
          }
        }
      }
      let current = NONE;
      if (repair) {
        const now = existing.filter((a) => a.employeeId === emp.id && a.date === day.date);
        if (now.length > 0) {
          current = cell.findIndex((o) => o.start === now[0].start && o.end === now[0].end);
          // A hand-made time that is still possible stays possible.
          if (current === NONE && day.hours && !blocked) {
            cell.push({ templateId: now[0].templateId, start: now[0].start, end: now[0].end });
            current = cell.length - 1;
          }
          // Two shifts on one day can never be kept as they are.
          if (current === NONE || now.length > 1) current = current === NONE ? UNAVAILABLE : current;
        }
      }
      rowOpts.push(cell);
      rowFixed.push(false);
      rowGrid.push(current >= 0 ? current : NONE);
      rowOrig.push(current);
    }
    opts.push(rowOpts);
    fixed.push(rowFixed);
    grid.push(rowGrid);
    orig.push(rowOrig);
  }

  // ---- cost ----
  const hoursTarget = employees.map((e) => {
    const steer = e.monthlyHours - carryIn(data, month, e);
    return Math.min(e.monthlyHours + settings.hoursToleranceHours, Math.max(e.monthlyHours - settings.hoursToleranceHours, steer));
  });

  const makeShift = (ei: number, di: number, oi: number): Assignment => {
    const o = opts[ei][di][oi];
    return { id: "", employeeId: employees[ei].id, date: days[di].date, start: o.start, end: o.end, templateId: o.templateId, locked: false };
  };
  const cellShifts = (ei: number, di: number): Assignment[] => {
    const oi = grid[ei][di];
    if (oi === NONE) return [];
    if (fixed[ei][di]) return opts[ei][di].map((_, k) => makeShift(ei, di, k));
    return [makeShift(ei, di, oi)];
  };
  // Sunday/holiday work counts extra towards the monthly hours.
  const dayFactor = days.map((d) => creditFactor(settings, d.date));
  const studentIds = new Set(employees.filter((e) => e.kind === "student").map((e) => e.id));
  const otherFixedByDay = days.map((d) => fixedOnly.filter((a) => a.date === d.date));

  const dayCost = (di: number): number => {
    const shifts: Assignment[] = [...otherFixedByDay[di]];
    for (let ei = 0; ei < employees.length; ei++) shifts.push(...cellShifts(ei, di));
    let c = 0;
    for (const v of checkDay(ctx, days[di], shifts)) c += violationCost(v);
    // Working students preferably on the busy days (Fri–Mon).
    const busy = (settings.targetStaffPerWeekday[days[di].weekday] ?? 0) >= 3;
    if (!busy) for (const s of shifts) if (studentIds.has(s.employeeId)) c += 8;
    return c;
  };

  const empCost = (ei: number): number => {
    const shifts: Assignment[] = [];
    const preference = employees[ei].preference;
    let minutes = 0;
    let preferenceCost = 0;
    for (let di = 0; di < days.length; di++) {
      for (const s of cellShifts(ei, di)) {
        shifts.push(s);
        const type = shiftType(s, days[di]);
        if (preference !== "none" && type !== preference) {
          preferenceCost += type === "mid" ? PREFERENCE_COST.mid : PREFERENCE_COST.other;
        }
        const length = s.end - s.start;
        let brk = 0;
        for (const r of settings.breakRules) if (length > r.overMinutes) brk = Math.max(brk, r.breakMinutes);
        minutes += (length - brk) * dayFactor[di];
      }
    }
    let c = 0;
    for (const v of checkEmployee(ctx, employees[ei], shifts)) c += violationCost(v);
    if (repair) {
      for (let di = 0; di < days.length; di++) if (!fixed[ei][di] && grid[ei][di] !== orig[ei][di]) c += CHANGE_COST;
    }
    const credited = minutes / 60 + (ctx.absenceHours.get(employees[ei].id) ?? 0);
    const dev = credited - hoursTarget[ei];
    return c + 0.6 * dev * dev + preferenceCost;
  };

  const dayCosts = days.map((_, di) => dayCost(di));
  const empCosts = employees.map((_, ei) => empCost(ei));
  const total = () => dayCosts.reduce((a, b) => a + b, 0) + empCosts.reduce((a, b) => a + b, 0);

  /** Applies cell changes, returns cost delta; call the returned undo to revert. */
  function apply(changes: [ei: number, di: number, oi: number][]): { delta: number; undo: () => void } {
    const before = changes.map(([ei, di]) => grid[ei][di]);
    const ds = [...new Set(changes.map((c) => c[1]))];
    const es = [...new Set(changes.map((c) => c[0]))];
    const oldD = ds.map((di) => dayCosts[di]);
    const oldE = es.map((ei) => empCosts[ei]);
    for (const [ei, di, oi] of changes) grid[ei][di] = oi;
    let delta = 0;
    ds.forEach((di, k) => { dayCosts[di] = dayCost(di); delta += dayCosts[di] - oldD[k]; });
    es.forEach((ei, k) => { empCosts[ei] = empCost(ei); delta += empCosts[ei] - oldE[k]; });
    return {
      delta,
      undo: () => {
        changes.forEach(([ei, di], k) => { grid[ei][di] = before[k]; });
        ds.forEach((di, k) => { dayCosts[di] = oldD[k]; });
        es.forEach((ei, k) => { empCosts[ei] = oldE[k]; });
      },
    };
  }

  const mutable: [number, number][] = [];
  for (let ei = 0; ei < employees.length; ei++) {
    for (let di = 0; di < days.length; di++) if (!fixed[ei][di] && opts[ei][di].length > 0) mutable.push([ei, di]);
  }

  // ---- greedy start: day by day, add the shift that helps most until nothing helps ----
  // (repair mode starts from the current plan instead)
  for (let di = 0; di < days.length && !repair; di++) {
    for (;;) {
      let best: { ei: number; oi: number; delta: number } | null = null;
      for (let ei = 0; ei < employees.length; ei++) {
        if (fixed[ei][di] || grid[ei][di] !== NONE) continue;
        for (let oi = 0; oi < opts[ei][di].length; oi++) {
          const { delta, undo } = apply([[ei, di, oi]]);
          undo();
          if (delta < -1e-9 && (!best || delta < best.delta)) best = { ei, oi, delta };
        }
      }
      if (!best) break;
      apply([[best.ei, di, best.oi]]);
    }
  }

  // ---- simulated annealing ----
  const bestGrid = grid.map((r) => [...r]);
  let current = total();
  let bestCost = current;
  const started = Date.now();
  const T0 = repair ? 25 : 60;
  const T1 = 0.3;
  let it = 0;
  const sameTemplate = (ei: number, di: number, templateId: string | null): number =>
    templateId === null ? NONE : opts[ei][di].findIndex((o) => o.templateId === templateId);

  for (; it < maxIterations && mutable.length > 0; it++) {
    if ((it & 255) === 0 && Date.now() - started > timeLimit) break;
    const temp = T0 * Math.pow(T1 / T0, it / maxIterations);
    const r = random();
    let changes: [number, number, number][] | null = null;

    if (r < 0.5) {
      // change one cell to another option (or free)
      const [ei, di] = mutable[Math.floor(random() * mutable.length)];
      const n = opts[ei][di].length;
      const pick = Math.floor(random() * (n + 1)) - 1;
      if (pick !== grid[ei][di]) changes = [[ei, di, pick]];
    } else if (r < 0.8) {
      // two people swap their shifts on the same day
      const [e1, di] = mutable[Math.floor(random() * mutable.length)];
      const e2 = Math.floor(random() * employees.length);
      if (e2 !== e1 && !fixed[e2][di]) {
        const t1 = grid[e1][di] === NONE ? null : opts[e1][di][grid[e1][di]].templateId;
        const t2 = grid[e2][di] === NONE ? null : opts[e2][di][grid[e2][di]].templateId;
        const n1 = sameTemplate(e1, di, t2);
        const n2 = sameTemplate(e2, di, t1);
        if ((t2 === null || n1 !== NONE) && (t1 === null || n2 !== NONE) && t1 !== t2) changes = [[e1, di, n1], [e2, di, n2]];
      }
    } else {
      // one person swaps two of their days
      const [ei, d1] = mutable[Math.floor(random() * mutable.length)];
      const d2 = Math.floor(random() * days.length);
      if (d2 !== d1 && !fixed[ei][d2]) {
        const t1 = grid[ei][d1] === NONE ? null : opts[ei][d1][grid[ei][d1]].templateId;
        const t2 = grid[ei][d2] === NONE ? null : opts[ei][d2][grid[ei][d2]].templateId;
        const n1 = sameTemplate(ei, d1, t2);
        const n2 = sameTemplate(ei, d2, t1);
        if ((t2 === null || n1 !== NONE) && (t1 === null || n2 !== NONE) && t1 !== t2) changes = [[ei, d1, n1], [ei, d2, n2]];
      }
    }
    if (!changes) continue;

    const { delta, undo } = apply(changes);
    if (delta <= 0 || random() < Math.exp(-delta / temp)) {
      current += delta;
      if (current < bestCost - 1e-9) {
        bestCost = current;
        for (let ei = 0; ei < grid.length; ei++) bestGrid[ei] = [...grid[ei]];
      }
    } else {
      undo();
    }
  }

  // ---- result ----
  const assignments: Assignment[] = [...fixedShifts];
  for (let ei = 0; ei < employees.length; ei++) {
    for (let di = 0; di < days.length; di++) {
      const oi = bestGrid[ei][di];
      if (fixed[ei][di] || oi === NONE) continue;
      // Unchanged cells keep their shift as it was (same id, template and times).
      const kept = repair && oi === orig[ei][di]
        ? existing.find((a) => a.employeeId === employees[ei].id && a.date === days[di].date)
        : undefined;
      assignments.push(kept ?? { ...makeShift(ei, di, oi), id: newId("s") });
    }
  }
  assignments.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const check = checkMonth(data, month, assignments);
  return { assignments, errors: check.errors, warnings: check.warnings, iterations: it, cost: bestCost };
}

// ---------------------------------------------------------------------------
// Suggestions: fix the current plan's errors with as few changes as possible
// ---------------------------------------------------------------------------

/** One person on one day, before and after the suggestion. */
export interface PlanChange {
  employeeId: string;
  date: ISODate;
  before: Assignment[];
  after: Assignment[];
}

export interface Suggestion {
  month: MonthKey;
  assignments: Assignment[];
  changes: PlanChange[];
  errorsBefore: number;
  errorsAfter: number;
  warningsAfter: number;
}

export function suggestFixes(data: AppData, month: MonthKey, options: Omit<ScheduleOptions, "repair" | "keep"> = {}): Suggestion {
  const before = (data.months[month]?.assignments ?? []).filter((a) => monthOf(a.date) === month);
  const result = generateSchedule(data, month, { timeLimitMs: 3000, ...options, repair: true });
  return {
    month,
    assignments: result.assignments,
    changes: diffPlans(before, result.assignments),
    errorsBefore: checkMonth(data, month).errors,
    errorsAfter: result.errors,
    warningsAfter: result.warnings,
  };
}

/** Cells (person × day) whose shifts differ between two plans. */
export function diffPlans(before: Assignment[], after: Assignment[]): PlanChange[] {
  const group = (list: Assignment[]) => {
    const map = new Map<string, Assignment[]>();
    for (const a of list) map.set(`${a.employeeId}|${a.date}`, [...(map.get(`${a.employeeId}|${a.date}`) ?? []), a]);
    return map;
  };
  const sig = (list: Assignment[] = []) => list.map((a) => `${a.start}-${a.end}`).sort().join(",");
  const b = group(before);
  const a = group(after);
  const changes: PlanChange[] = [];
  for (const key of new Set([...b.keys(), ...a.keys()])) {
    if (sig(b.get(key)) === sig(a.get(key))) continue;
    const [employeeId, date] = key.split("|");
    changes.push({ employeeId, date, before: b.get(key) ?? [], after: a.get(key) ?? [] });
  }
  return changes.sort((x, y) => x.date.localeCompare(y.date) || x.employeeId.localeCompare(y.employeeId));
}
