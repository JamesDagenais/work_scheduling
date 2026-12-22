// Small builders that keep the tests readable.
import type { AppData, Assignment, Employee, EmployeeKind, ISODate, MonthKey, Wish, WishKind } from "../domain/types";
import { emptyAppData, newEmployee } from "../domain/defaults";
import { parseTime } from "../domain/time";

export function makeData(employees: Array<[id: string, kind: EmployeeKind, monthlyHours: number, extra?: Partial<Employee>]>): AppData {
  const data = emptyAppData();
  data.employees = employees.map(([id, kind, hours, extra]) => ({ ...newEmployee(id, id, kind, hours), ...extra }));
  return data;
}

let seq = 0;

/** shift("A", "2027-02-02", "6-15") – times in short notation ("20.3" = 20:30). */
export function shift(employeeId: string, date: ISODate, range: string, locked = false): Assignment {
  const [a, b] = range.split("-");
  const start = parseTime(a);
  const end = parseTime(b);
  if (start === null || end === null) throw new Error(`bad range ${range}`);
  return { id: `s${++seq}`, employeeId, date, start, end, templateId: null, locked };
}

export function setMonth(data: AppData, month: MonthKey, assignments: Assignment[]): AppData {
  data.months[month] = { month, assignments, carryIn: {}, closed: false, closingBalance: {} };
  return data;
}

export function wish(employeeId: string, kind: WishKind, from: ISODate, to: ISODate = from, extra: Partial<Wish> = {}): Wish {
  return { id: `w${++seq}`, employeeId, from, to, kind, time: null, hard: true, weekdays: [], note: "", ...extra };
}
