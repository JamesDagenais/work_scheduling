import { describe, expect, it } from "vitest";
import { diffPlans, generateSchedule, suggestFixes } from "./scheduler";
import { checkMonth } from "./checker";
import { monthAccount } from "./hours";
import type { AppData } from "./types";
import { dayInfo, shiftType } from "./calendar";
import { weekdayOf } from "./time";
import { makeData, setMonth, shift, wish } from "../test/fixtures";

/** An invented shop: 6 regular staff, 1 in training, 2 working students. */
function shop(): AppData {
  return makeData([
    ["A", "regular", 174],
    ["B", "regular", 174],
    ["C", "regular", 130],
    ["D", "regular", 90],
    ["E", "regular", 110],
    ["G", "regular", 70],
    ["H", "regular", 40, { inTraining: true, canOpen: false, canClose: true }],
    ["I", "student", 15],
    ["K", "student", 18],
  ]);
}

function plan(data: AppData, month: string, seed = 1) {
  const result = generateSchedule(data, month, { seed, timeLimitMs: 20_000 });
  setMonth(data, month, result.assignments);
  return result;
}

describe("scheduler", () => {
  it("produces a plan without any errors or warnings", () => {
    const data = shop();
    data.wishes = [wish("A", "vacation", "2027-01-11", "2027-01-16")];
    const result = plan(data, "2027-01");
    const check = checkMonth(data, "2027-01");
    expect(check.violations).toEqual([]);
    expect(result.errors).toBe(0);
  }, 30_000);

  it("keeps all staffing rules even when the contract hours cannot all be met", () => {
    // February without any vacation: 28 days × (8,5 + 8 + 8) h is less than the contract hours
    // minus tolerance, so someone must end up short – but never at the cost of staffing rules.
    const data = shop();
    plan(data, "2027-02");
    const errors = checkMonth(data, "2027-02").violations.filter((v) => v.severity === "error");
    expect(errors.every((v) => v.code === "HOURS_RANGE")).toBe(true);
  }, 30_000);

  it("keeps everyone within ±10 h of their contract hours", () => {
    const data = shop();
    plan(data, "2027-03", 7);
    for (const e of data.employees) {
      expect(Math.abs(monthAccount(data, "2027-03", e).diff), e.id).toBeLessThanOrEqual(10);
    }
  }, 30_000);

  it("respects vacation and hard wishes", () => {
    const data = shop();
    data.wishes = [
      wish("A", "vacation", "2027-02-08", "2027-02-14"),
      wish("B", "off", "2027-02-13", "2027-02-13", { note: "Arzttermin" }),
      wish("C", "notAfter", "2027-02-08", "2027-02-14", { time: 17 * 60 }),
    ];
    plan(data, "2027-02", 3);
    const shifts = data.months["2027-02"].assignments;
    expect(shifts.filter((s) => s.employeeId === "A" && s.date >= "2027-02-08" && s.date <= "2027-02-14")).toEqual([]);
    expect(shifts.filter((s) => s.employeeId === "B" && s.date === "2027-02-13")).toEqual([]);
    expect(shifts.filter((s) => s.employeeId === "C" && s.date >= "2027-02-08" && s.date <= "2027-02-14" && s.end > 17 * 60)).toEqual([]);
    expect(checkMonth(data, "2027-02").errors).toBe(0);
  }, 30_000);

  it("keeps locked shifts and only re-plans the rest", () => {
    const data = shop();
    const locked = shift("D", "2027-02-10", "10-16", true);
    setMonth(data, "2027-02", [locked, shift("A", "2027-02-11", "6-15")]);
    const result = generateSchedule(data, "2027-02", { seed: 2, timeLimitMs: 20_000 });
    expect(result.assignments).toContainEqual(locked);
    expect(result.assignments.filter((a) => a.employeeId === "D" && a.date === "2027-02-10")).toHaveLength(1);
  }, 30_000);

  it("plans only trained people on opening and closing shifts", () => {
    const data = shop();
    data.employees.find((e) => e.id === "G")!.canOpen = false;
    data.employees.find((e) => e.id === "D")!.canClose = false;
    data.employees.find((e) => e.id === "H")!.canClose = true;
    const { assignments } = plan(data, "2027-03", 4);
    const type = (id: string) => assignments.filter((a) => a.employeeId === id).map((a) => shiftType(a, dayInfo(data, a.date)));
    expect(type("G")).not.toContain("early");
    expect(type("D")).not.toContain("late");
    expect(type("H").length).toBeGreaterThan(0);
    expect(checkMonth(data, "2027-03").violations).toEqual([]);
  }, 30_000);

  it("gives people mainly the shift type they prefer", () => {
    const data = shop();
    data.employees.find((e) => e.id === "A")!.preference = "early";
    data.employees.find((e) => e.id === "C")!.preference = "late";
    data.employees.find((e) => e.id === "G")!.preference = "late";
    const { assignments } = plan(data, "2027-03", 5);
    const share = (id: string, pref: string) => {
      const mine = assignments.filter((a) => a.employeeId === id);
      return mine.filter((a) => shiftType(a, dayInfo(data, a.date)) === pref).length / mine.length;
    };
    expect(share("A", "early")).toBeGreaterThanOrEqual(0.9);
    expect(share("C", "late")).toBeGreaterThanOrEqual(0.9);
    expect(share("G", "late")).toBeGreaterThanOrEqual(0.9);
    expect(checkMonth(data, "2027-03").errors).toBe(0);
  }, 30_000);

  it("gives someone who prefers the middle mainly middle shifts", () => {
    const data = shop();
    data.employees.find((e) => e.id === "D")!.preference = "mid";
    const { assignments } = plan(data, "2027-03", 5);
    const mine = assignments.filter((a) => a.employeeId === "D");
    const mid = mine.filter((a) => shiftType(a, dayInfo(data, a.date)) === "mid");
    expect(mid.length / mine.length).toBeGreaterThanOrEqual(0.8);
    expect(checkMonth(data, "2027-03").errors).toBe(0);
  }, 30_000);

  it("fulfils a binding wish for a middle shift", () => {
    const data = shop();
    data.wishes = [wish("B", "midShift", "2027-03-09"), wish("C", "midShift", "2027-03-15", "2027-03-21")];
    const { assignments } = plan(data, "2027-03", 6);
    const types = (id: string, from: string, to: string) => assignments
      .filter((a) => a.employeeId === id && a.date >= from && a.date <= to).map((a) => shiftType(a, dayInfo(data, a.date)));
    expect(types("B", "2027-03-09", "2027-03-09")).toEqual(["mid"]);
    expect(types("C", "2027-03-15", "2027-03-21").every((t) => t === "mid")).toBe(true);
    expect(checkMonth(data, "2027-03").errors).toBe(0);
  }, 30_000);

  it("plans people with fixed times only then", () => {
    const data = shop();
    const g = data.employees.find((e) => e.id === "G")!;
    Object.assign(g, { monthlyHours: 35, fixedTimes: [{ weekday: 0, shift: "hours", start: 13 * 60, end: 20 * 60 }] });
    const k = data.employees.find((e) => e.id === "K")!; // a student who only works Wednesdays, late
    k.fixedTimes = [{ weekday: 3, shift: "late", start: 0, end: 0 }];
    const { assignments } = plan(data, "2027-03", 7);
    const of = (id: string) => assignments.filter((a) => a.employeeId === id);
    expect(of("G").length).toBeGreaterThan(0);
    for (const a of of("G")) expect([weekdayOf(a.date), a.start, a.end]).toEqual([0, 13 * 60, 20 * 60]);
    expect(of("K").length).toBeGreaterThan(0);
    for (const a of of("K")) expect([weekdayOf(a.date), shiftType(a, dayInfo(data, a.date))]).toEqual([3, "late"]);
    expect(checkMonth(data, "2027-03").violations.filter((v) => v.code === "FIXED_TIMES")).toEqual([]);
  }, 30_000);

  it("is reproducible with the same seed", () => {
    const a = generateSchedule(shop(), "2027-02", { seed: 5, iterations: 5000, timeLimitMs: 60_000 });
    const b = generateSchedule(shop(), "2027-02", { seed: 5, iterations: 5000, timeLimitMs: 60_000 });
    const strip = (r: typeof a) => r.assignments.map(({ id: _id, ...rest }) => rest);
    expect(strip(a)).toEqual(strip(b));
  }, 30_000);
});

describe("suggested fixes", () => {
  it("fixes errors with few changes and leaves the rest of the plan alone", () => {
    const data = shop();
    plan(data, "2027-01");
    const month = data.months["2027-01"];
    // break the plan: nobody works on 13 January, and one shift elsewhere is locked
    const removed = month.assignments.filter((a) => a.date === "2027-01-13");
    month.assignments = month.assignments.filter((a) => a.date !== "2027-01-13");
    month.assignments[0].locked = true;
    const locked = { ...month.assignments[0] };
    expect(checkMonth(data, "2027-01").errors).toBeGreaterThan(0);

    const s = suggestFixes(data, "2027-01", { seed: 3 });
    expect(s.errorsBefore).toBeGreaterThan(0);
    expect(s.errorsAfter).toBe(0);
    expect(s.changes.length).toBeGreaterThan(0);
    expect(s.changes.length).toBeLessThanOrEqual(removed.length + 4);
    expect(s.assignments).toContainEqual(locked);
    // shifts the suggestion does not touch stay exactly as they were
    const changed = new Set(s.changes.map((c) => `${c.employeeId}|${c.date}`));
    const untouched = month.assignments.filter((a) => !changed.has(`${a.employeeId}|${a.date}`));
    const ids = new Set(s.assignments.map((a) => a.id));
    expect(untouched.every((a) => ids.has(a.id))).toBe(true);
  }, 30_000);

  it("lists only cells whose shifts differ", () => {
    const before = [shift("A", "2027-01-05", "6-15"), shift("B", "2027-01-05", "12-20.3")];
    const after = [shift("A", "2027-01-05", "6-15"), shift("B", "2027-01-05", "14-20.3"), shift("C", "2027-01-06", "6-15")];
    const changes = diffPlans(before, after);
    expect(changes.map((c) => [c.employeeId, c.date, c.before.length, c.after.length])).toEqual([
      ["B", "2027-01-05", 1, 1],
      ["C", "2027-01-06", 0, 1],
    ]);
  });
});
