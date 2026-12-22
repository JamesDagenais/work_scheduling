// Example data for trying the program out: an invented shop with an invented team.
import type { AppData, MonthKey } from "./types";
import { defaultCostData, type CostData } from "./costs";
import { emptyAppData, newEmployee } from "./defaults";
import { addDays, addMonths, daysOfMonth } from "./time";
import { generateSchedule } from "./scheduler";
import { applySchedule, closeMonth } from "./actions";
import { carryIn } from "./hours";

export function demoData(month: MonthKey): AppData {
  const data = emptyAppData();
  data.shopName = "Beispiel-Filiale";
  data.employees = [
    { ...newEmployee("e1", "Anna Becker", "regular", 174), preference: "early", vacationDays: 30 },
    { ...newEmployee("e2", "Ben Schulz", "regular", 174), vacationDays: 30 },
    { ...newEmployee("e3", "Clara Wagner", "regular", 130), preference: "late", vacationDays: 30 },
    { ...newEmployee("e4", "David Hoffmann", "regular", 90), vacationDays: 30 },
    { ...newEmployee("e5", "Eva Richter", "regular", 110), preference: "early", vacationDays: 30 },
    // not yet trained for opening, prefers late shifts
    { ...newEmployee("e6", "Felix Klein", "regular", 70), canOpen: false, preference: "late", vacationDays: 30 },
    // in training (buddy system), already works late shifts next to a trained colleague
    { ...newEmployee("e7", "Greta Wolf", "regular", 40), inTraining: true, canOpen: false, canClose: true, preference: "late", vacationDays: 30 },
    newEmployee("e8", "Hannes Braun", "student", 15),
    newEmployee("e9", "Ida Neumann", "student", 18),
  ];
  const days = daysOfMonth(month);
  const first = days[0];
  data.wishes = [
    { id: "w1", employeeId: "e1", from: addDays(first, 7), to: addDays(first, 12), kind: "vacation", time: null, hard: true, weekdays: [], note: "" },
    { id: "w2", employeeId: "e2", from: addDays(first, 12), to: addDays(first, 12), kind: "off", time: null, hard: true, weekdays: [], note: "Arzttermin" },
    { id: "w3", employeeId: "e4", from: addDays(first, 7), to: addDays(first, 13), kind: "notAfter", time: 17 * 60, hard: true, weekdays: [], note: "Keine Abende" },
    { id: "w4", employeeId: "e5", from: first, to: days[days.length - 1], kind: "off", time: null, hard: false, weekdays: [3], note: "Mittwochs möglichst frei" },
    { id: "w5", employeeId: "e3", from: addDays(first, 19), to: addDays(first, 21), kind: "sick", time: null, hard: true, weekdays: [], note: "" },
    { id: "w6", employeeId: "e4", from: addDays(first, 26), to: addDays(first, 26), kind: "sick", time: null, hard: true, weekdays: [], note: "" },
  ];
  return data;
}

/**
 * Some invented history for the cost view: the months before `month` planned and closed,
 * with vacation and sick days. Ben kept working a little more than his contract and Felix
 * a little less, so their hour accounts drift.
 */
export function addDemoHistory(data: AppData, month: MonthKey, months = 5): AppData {
  const drift: Record<string, number> = { e2: 4, e6: -4 };
  // [person, months back, first day, number of days, kind]
  const absences: Array<[string, number, number, number, "vacation" | "sick"]> = [
    ["e1", 5, 4, 12, "vacation"], ["e3", 5, 18, 3, "sick"], ["e2", 4, 1, 6, "vacation"], ["e5", 4, 10, 2, "sick"],
    ["e4", 3, 7, 13, "vacation"], ["e2", 3, 20, 4, "sick"], ["e6", 2, 2, 6, "vacation"], ["e3", 2, 14, 6, "vacation"],
    ["e1", 1, 9, 2, "sick"], ["e5", 1, 15, 6, "vacation"],
  ];
  absences.forEach(([employeeId, back, day, length, kind], i) => {
    const from = addDays(daysOfMonth(addMonths(month, -back))[0], day - 1);
    data.wishes.push({ id: `h${i}`, employeeId, from, to: addDays(from, length - 1), kind, time: null, hard: true, weekdays: [], note: "" });
  });
  const contract = new Map(data.employees.map((e) => [e.id, e.monthlyHours]));
  for (let back = months; back >= 1; back--) {
    const m = addMonths(month, -back);
    // the scheduler steers towards contract − carry-over; aim the drifting people past it
    for (const e of data.employees) if (e.id in drift) e.monthlyHours += drift[e.id] + carryIn(data, m, e);
    const plan = generateSchedule(data, m, { seed: back, iterations: 4000, timeLimitMs: 400 }).assignments;
    for (const e of data.employees) e.monthlyHours = contract.get(e.id)!;
    applySchedule(data, m, plan);
    closeMonth(data, m);
  }
  return data;
}

/** Invented gross monthly salaries for the example shop (Greta, Hannes and Ida are Minijobs). */
export function demoCostData(): CostData {
  return {
    ...defaultCostData(),
    salaries: { e1: 2900, e2: 2800, e3: 1950, e4: 1600, e5: 1600, e6: 1250, e7: 600, e8: 180, e9: 300 },
  };
}
