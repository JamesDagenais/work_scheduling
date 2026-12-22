// All edits to the data go through these functions. They mutate the AppData they
// are given (the UI passes its reactive state; tests pass plain objects).

import type { AppData, Assignment, Employee, ISODate, Minutes, MonthKey, MonthPlan, Wish } from "./types";
import { dayInfo, resolveTemplate } from "./calendar";
import { monthAccount } from "./hours";
import { newId } from "./defaults";
import { addDays, monthOf } from "./time";

export function ensureMonth(data: AppData, month: MonthKey): MonthPlan {
  if (!data.months[month]) {
    data.months[month] = { month, assignments: [], carryIn: {}, closed: false, closingBalance: {} };
  }
  return data.months[month];
}

export function shiftsAt(data: AppData, employeeId: string, date: ISODate): Assignment[] {
  return (data.months[monthOf(date)]?.assignments ?? []).filter((a) => a.employeeId === employeeId && a.date === date);
}

function findShift(data: AppData, id: string): { plan: MonthPlan; index: number } | null {
  for (const plan of Object.values(data.months)) {
    const index = plan.assignments.findIndex((a) => a.id === id);
    if (index >= 0) return { plan, index };
  }
  return null;
}

/** Times of a template on a date, or null if the shop is closed then. */
export function templateTimes(data: AppData, templateId: string, date: ISODate): { start: Minutes; end: Minutes } | null {
  const t = data.templates.find((x) => x.id === templateId);
  return t ? resolveTemplate(t, dayInfo(data, date)) : null;
}

/** Puts a template shift into a cell, replacing what was there. Returns false if the shop is closed. */
export function placeTemplate(data: AppData, employeeId: string, date: ISODate, templateId: string): boolean {
  const times = templateTimes(data, templateId, date);
  if (!times) return false;
  const plan = ensureMonth(data, monthOf(date));
  const existing = plan.assignments.find((a) => a.employeeId === employeeId && a.date === date);
  removeAbsence(data, employeeId, date);
  if (existing) {
    existing.start = times.start;
    existing.end = times.end;
    existing.templateId = templateId;
  } else {
    plan.assignments.push({ id: newId("s"), employeeId, date, ...times, templateId, locked: false });
  }
  return true;
}

export function setShiftTimes(data: AppData, employeeId: string, date: ISODate, start: Minutes, end: Minutes): void {
  const plan = ensureMonth(data, monthOf(date));
  const existing = plan.assignments.find((a) => a.employeeId === employeeId && a.date === date);
  const templateId = data.templates.find((t) => {
    const times = templateTimes(data, t.id, date);
    return times && times.start === start && times.end === end;
  })?.id ?? null;
  removeAbsence(data, employeeId, date);
  if (existing) Object.assign(existing, { start, end, templateId });
  else plan.assignments.push({ id: newId("s"), employeeId, date, start, end, templateId, locked: false });
}

/** Times for a shift moved to another date: template shifts follow that day's opening hours. */
function timesOn(data: AppData, a: Assignment, date: ISODate): { start: Minutes; end: Minutes } {
  if (a.templateId && date !== a.date) {
    const times = templateTimes(data, a.templateId, date);
    if (times) return times;
  }
  return { start: a.start, end: a.end };
}

/**
 * Drag & drop: moves a shift to another cell. If that cell already has a shift,
 * the two are swapped. With copy = true the original stays where it was.
 */
export function moveShift(data: AppData, shiftId: string, toEmployee: string, toDate: ISODate, copy = false): void {
  const found = findShift(data, shiftId);
  if (!found) return;
  const source = found.plan.assignments[found.index];
  if (source.employeeId === toEmployee && source.date === toDate) return;
  if (monthOf(source.date) !== monthOf(toDate)) return; // the grid only shows one month

  const plan = found.plan;
  const target = plan.assignments.find((a) => a.employeeId === toEmployee && a.date === toDate);
  const movedTimes = timesOn(data, source, toDate);
  removeAbsence(data, toEmployee, toDate);

  if (copy) {
    if (target) Object.assign(target, movedTimes, { templateId: source.templateId });
    else plan.assignments.push({ ...source, ...movedTimes, id: newId("s"), employeeId: toEmployee, date: toDate, locked: false });
    return;
  }
  if (target) {
    const backTimes = timesOn(data, target, source.date);
    Object.assign(target, backTimes, { employeeId: source.employeeId, date: source.date });
  }
  Object.assign(source, movedTimes, { employeeId: toEmployee, date: toDate });
}

export function removeShift(data: AppData, shiftId: string): void {
  const found = findShift(data, shiftId);
  if (found) found.plan.assignments.splice(found.index, 1);
}

export function toggleLock(data: AppData, shiftId: string): void {
  const found = findShift(data, shiftId);
  if (found) found.plan.assignments[found.index].locked = !found.plan.assignments[found.index].locked;
}

/** Clears a cell: removes the shift and a single-day absence. */
export function clearCell(data: AppData, employeeId: string, date: ISODate): void {
  const plan = data.months[monthOf(date)];
  if (plan) plan.assignments = plan.assignments.filter((a) => !(a.employeeId === employeeId && a.date === date));
  removeAbsence(data, employeeId, date);
}

/** Marks a single day as Urlaub/Krank (removes the shift there). */
export function setAbsence(data: AppData, employeeId: string, date: ISODate, kind: "vacation" | "sick"): void {
  const plan = data.months[monthOf(date)];
  if (plan) plan.assignments = plan.assignments.filter((a) => !(a.employeeId === employeeId && a.date === date));
  removeAbsence(data, employeeId, date);
  data.wishes.push({ id: newId("w"), employeeId, from: date, to: date, kind, time: null, hard: true, weekdays: [], note: "" });
}

/** Removes an absence on a single day; longer absences are split around it. */
export function removeAbsence(data: AppData, employeeId: string, date: ISODate): void {
  const next: Wish[] = [];
  for (const w of data.wishes) {
    const hit = w.employeeId === employeeId && (w.kind === "vacation" || w.kind === "sick") && w.from <= date && w.to >= date && w.weekdays.length === 0;
    if (!hit) {
      next.push(w);
      continue;
    }
    if (w.from < date) next.push({ ...w, id: newId("w"), to: addDays(date, -1) });
    if (w.to > date) next.push({ ...w, id: newId("w"), from: addDays(date, 1) });
  }
  if (next.length !== data.wishes.length || next.some((w, i) => w !== data.wishes[i])) data.wishes = next;
}

export function clearMonth(data: AppData, month: MonthKey, keepLocked = true): void {
  const plan = ensureMonth(data, month);
  plan.assignments = keepLocked ? plan.assignments.filter((a) => a.locked) : [];
}

export function applySchedule(data: AppData, month: MonthKey, assignments: Assignment[]): void {
  ensureMonth(data, month).assignments = assignments;
}

/** Freezes the month: its balances become the next month's carry-over. */
export function closeMonth(data: AppData, month: MonthKey): void {
  const plan = ensureMonth(data, month);
  const balances: Record<string, number> = {};
  for (const e of data.employees) balances[e.id] = Math.round(monthAccount(data, month, e).balance * 100) / 100;
  plan.closingBalance = balances;
  plan.closed = true;
}

export function reopenMonth(data: AppData, month: MonthKey): void {
  const plan = ensureMonth(data, month);
  plan.closed = false;
  plan.closingBalance = {};
}

export function deleteEmployee(data: AppData, employeeId: string): void {
  data.employees = data.employees.filter((e) => e.id !== employeeId);
  data.wishes = data.wishes.filter((w) => w.employeeId !== employeeId);
  for (const plan of Object.values(data.months)) {
    if (!plan.closed) plan.assignments = plan.assignments.filter((a) => a.employeeId !== employeeId);
  }
}

export function upsertEmployee(data: AppData, employee: Employee): void {
  const i = data.employees.findIndex((e) => e.id === employee.id);
  if (i >= 0) data.employees[i] = employee;
  else data.employees.push(employee);
}

export function upsertWish(data: AppData, wish: Wish): void {
  const i = data.wishes.findIndex((w) => w.id === wish.id);
  if (i >= 0) data.wishes[i] = wish;
  else data.wishes.push(wish);
}

export function deleteWish(data: AppData, wishId: string): void {
  data.wishes = data.wishes.filter((w) => w.id !== wishId);
}
