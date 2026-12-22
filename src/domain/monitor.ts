// Monitoring for the cost view: where the paid hours stand per person, how the team's
// hour account develops over the months, vacation and sick days, and what needs attention.
// Salaries are fixed, so the money that can leak is in the hour accounts: overtime that has
// to be paid out or given back later, and vacation that piles up at the end of the year.

import type { AppData, Employee, MonthKey } from "./types";
import { absenceOn, monthAccount, type MonthAccount } from "./hours";
import { personCost, type CostData } from "./costs";
import { addMonths, daysOfMonth, weekdayOf } from "./time";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Cost of one contract hour of this person; null without a salary. */
function hourRate(emp: Employee, costs: CostData | null): number | null {
  if (!costs || !(emp.id in costs.salaries)) return null;
  return personCost(emp, costs).hourlyCost;
}

// ---------------------------------------------------------------------------
// Hour accounts
// ---------------------------------------------------------------------------

export interface PersonBalance {
  employee: Employee;
  account: MonthAccount;
  /** Balance at the end of the month in euros (balance × cost per contract hour); null without a salary. */
  value: number | null;
  /** Further from zero than the allowed deviation in the settings. */
  outside: boolean;
}

export interface TeamBalance {
  people: PersonBalance[];
  /** Sum of everyone's balances at the end of the month. */
  balance: number;
  /** Euro value of the people with a salary. */
  value: number;
}

export function teamBalance(data: AppData, month: MonthKey, employees: Employee[], costs: CostData | null): TeamBalance {
  const tolerance = data.settings.hoursToleranceHours;
  const people = employees.map((employee): PersonBalance => {
    const account = monthAccount(data, month, employee);
    const rate = hourRate(employee, costs);
    return { employee, account, value: rate === null ? null : account.balance * rate, outside: Math.abs(account.balance) > tolerance };
  });
  return { people, balance: sum(people.map((p) => p.account.balance)), value: sum(people.map((p) => p.value ?? 0)) };
}

// ---------------------------------------------------------------------------
// Trend over the months
// ---------------------------------------------------------------------------

export interface TrendMonth {
  month: MonthKey;
  /** Team balance at the end of the month. */
  balance: number;
  /** Change of the team balance in this month (Ist − Soll). */
  diff: number;
  workedHours: number;
  /** Extra hours credited for Sunday/holiday work. */
  bonusHours: number;
  absenceHours: number;
  /** Euro values; 0 for people without a salary. */
  balanceValue: number;
  bonusValue: number;
  absenceValue: number;
}

/** The planned months among the `count` months up to and including `last`, oldest first. */
export function trend(data: AppData, last: MonthKey, employees: Employee[], costs: CostData | null, count = 12): TrendMonth[] {
  const result: TrendMonth[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const month = addMonths(last, -i);
    if (!data.months[month]?.assignments.length) continue;
    const row: TrendMonth = { month, balance: 0, diff: 0, workedHours: 0, bonusHours: 0, absenceHours: 0, balanceValue: 0, bonusValue: 0, absenceValue: 0 };
    for (const emp of employees) {
      const a = monthAccount(data, month, emp);
      const rate = hourRate(emp, costs) ?? 0;
      row.balance += a.balance;
      row.diff += a.diff;
      row.workedHours += a.workedHours;
      row.bonusHours += a.bonusHours;
      row.absenceHours += a.absenceHours;
      row.balanceValue += a.balance * rate;
      row.bonusValue += a.bonusHours * rate;
      row.absenceValue += a.absenceHours * rate;
    }
    result.push(row);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Vacation and sick days
// ---------------------------------------------------------------------------

export interface AbsenceYear {
  employee: Employee;
  /** Vacation days per year from the person's details; 0 = not entered. */
  entitlement: number;
  /** Vacation days in the year, taken or already entered for later. */
  vacationTaken: number;
  /** entitlement − vacationTaken; null when no entitlement is entered. */
  vacationLeft: number | null;
  sickDays: number;
  /** Vacation and sick days in the selected month. */
  monthVacation: number;
  monthSick: number;
}

/**
 * Vacation and sick days are counted like the hour account counts them: only on the
 * weekdays on which an absence is credited (settings, usually Monday to Saturday).
 */
export function absenceYear(data: AppData, month: MonthKey, employees: Employee[]): AbsenceYear[] {
  const year = month.slice(0, 4);
  const credited = new Set(data.settings.absenceCreditWeekdays);
  const days = Array.from({ length: 12 }, (_, i) => daysOfMonth(`${year}-${String(i + 1).padStart(2, "0")}`))
    .flat()
    .filter((d) => credited.has(weekdayOf(d)));
  return employees.map((employee) => {
    let vacationTaken = 0, sickDays = 0, monthVacation = 0, monthSick = 0;
    for (const date of days) {
      const kind = absenceOn(data.wishes, employee.id, date);
      if (!kind) continue;
      const inMonth = date.startsWith(month);
      if (kind === "vacation") { vacationTaken++; if (inMonth) monthVacation++; }
      else { sickDays++; if (inMonth) monthSick++; }
    }
    const entitlement = employee.vacationDays;
    return { employee, entitlement, vacationTaken, vacationLeft: entitlement > 0 ? entitlement - vacationTaken : null, sickDays, monthVacation, monthSick };
  });
}

// ---------------------------------------------------------------------------
// What needs attention
// ---------------------------------------------------------------------------

export interface CostAlert {
  id: string;
  severity: "warn" | "info";
  text: string;
}

const firstName = (e: Employee) => e.name.split(/\s+/)[0];
const fmt = (hours: number) => Math.round(hours).toLocaleString("de-DE");

/** Vacation left over that is worth a word: from October on, or more than can still be taken. */
const VACATION_FROM_MONTH = 10;

export function costAlerts(
  data: AppData,
  month: MonthKey,
  balances: TeamBalance,
  absences: AbsenceYear[],
): CostAlert[] {
  const alerts: CostAlert[] = [];
  const tolerance = data.settings.hoursToleranceHours;

  if (!data.months[month]?.assignments.length) {
    alerts.push({ id: "no-plan", severity: "info", text: "Für diesen Monat gibt es noch keinen Plan – die Stundenkonten zeigen nur Urlaub und Krankheit." });
  }

  for (const p of balances.people) {
    if (!p.outside) continue;
    const b = p.account.balance;
    const money = p.value !== null ? ` (≈ ${Math.round(Math.abs(p.value)).toLocaleString("de-DE")} €)` : "";
    alerts.push({
      id: `balance-${p.employee.id}`,
      severity: "warn",
      text: b > 0
        ? `${firstName(p.employee)} hat ${fmt(b)} Plusstunden${money} – mehr als die erlaubten ${fmt(tolerance)} Std.`
        : `${firstName(p.employee)} hat ${fmt(-b)} Minusstunden${money} – mehr als die erlaubten ${fmt(tolerance)} Std.`,
    });
  }

  if (Number(month.slice(5)) >= VACATION_FROM_MONTH) {
    const open = absences.filter((a) => (a.vacationLeft ?? 0) > 0);
    if (open.length > 0) {
      const total = sum(open.map((a) => a.vacationLeft!));
      alerts.push({
        id: "vacation-left",
        severity: "warn",
        text: `Noch ${total} Urlaubstage offen bis Jahresende: ${open.map((a) => `${firstName(a.employee)} ${a.vacationLeft}`).join(", ")}.`,
      });
    }
  }
  for (const a of absences) {
    if (a.vacationLeft !== null && a.vacationLeft < 0) {
      alerts.push({ id: `vacation-over-${a.employee.id}`, severity: "warn", text: `${firstName(a.employee)} hat ${-a.vacationLeft} Urlaubstage mehr eingetragen als Anspruch.` });
    }
  }

  const noEntitlement = absences.filter((a) => a.entitlement === 0 && a.employee.kind === "regular");
  if (noEntitlement.length > 0) {
    alerts.push({ id: "no-entitlement", severity: "info", text: `Urlaubsanspruch fehlt für ${noEntitlement.map((a) => firstName(a.employee)).join(", ")} – bei der Person eintragen.` });
  }

  return alerts;
}
