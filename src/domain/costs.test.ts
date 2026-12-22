import { describe, expect, it } from "vitest";
import {
  applyLevers, costOverview, defaultCostData, leversOf, monthNeed, normalizeCostData, payCategory, personCost, withLevers, yearNeed,
} from "./costs";
import { demoData } from "./demo";
import { makeData, setMonth, shift, wish } from "../test/fixtures";
import { formatTime } from "./time";

const times = (list: { start: number; end: number }[]) => list.map((s) => `${formatTime(s.start)}-${formatTime(s.end)}`);

describe("salaries and employer contributions", () => {
  const costs = { ...defaultCostData(), salaries: { A: 2900, M: 500, S: 1200 } };
  const data = makeData([["A", "regular", 174], ["M", "regular", 40], ["S", "student", 80], ["X", "regular", 100]]);
  const [a, m, s, x] = data.employees;

  it("treats pay up to the Minijob limit as a Minijob, whatever the person's type", () => {
    expect(payCategory(a, 2900, costs)).toBe("regular");
    expect(payCategory(m, 500, costs)).toBe("minijob");
    expect(payCategory(s, 1200, costs)).toBe("student");
    expect(payCategory(s, 300, costs)).toBe("minijob");
  });

  it("adds the employer contributions and spreads the cost over the contract hours", () => {
    expect(personCost(a, costs)).toMatchObject({ salary: 2900, rate: 21, monthlyCost: 3509 });
    expect(personCost(a, costs).hourlyCost).toBeCloseTo(3509 / 174, 6);
    expect(personCost(m, costs).monthlyCost).toBeCloseTo(655, 6);
    expect(personCost(x, costs)).toMatchObject({ salary: null, monthlyCost: 0 });
  });

  it("reads stored cost data defensively", () => {
    expect(normalizeCostData({ salaries: { A: 2000, B: "x", C: -5 }, rates: { minijob: 30 } })).toEqual({
      salaries: { A: 2000 }, rates: { regular: 21, minijob: 30, student: 10 }, minijobLimit: 633,
    });
    expect(normalizeCostData(null)).toEqual(defaultCostData());
  });
});

describe("cost overview of a month", () => {
  it("splits the fixed cost into shifts, Sunday credit, absences and the rest", () => {
    const data = makeData([["A", "regular", 100], ["B", "regular", 100]]);
    data.wishes = [wish("B", "vacation", "2027-02-01", "2027-02-06")]; // Mon–Sat: 6 days × 100/26 h
    // A: Tue 8 h + Sun 8 h (counts 12 h)
    setMonth(data, "2027-02", [shift("A", "2027-02-02", "10-18"), shift("A", "2027-02-07", "10-18")]);
    const costs = { ...defaultCostData(), salaries: { A: 2000 } }; // B has no salary yet
    const o = costOverview(data, "2027-02", costs, data.employees);
    const hourly = 2420 / 100;
    expect(o.total).toBeCloseTo(2420, 6);
    expect(o.missing.map((e) => e.id)).toEqual(["B"]);
    expect(o.shifts).toBeCloseTo(20 * hourly, 6);
    expect(o.bonus).toBeCloseTo(4 * hourly, 6);
    expect(o.absences).toBe(0);
    expect(o.rest).toBeCloseTo(80 * hourly, 6);
    expect(o.plannedHours).toBe(20);
    const sunday = o.byWeekday.find((w) => w.weekday === 0)!;
    expect(sunday).toMatchObject({ openDays: 4, hours: 12 });
    expect(o.byWeekday[0].weekday).toBe(1); // Monday first
  });
});

describe("minimum need", () => {
  const data = makeData([]);

  it("finds the cheapest shifts that meet every staffing rule", () => {
    const need = monthNeed(data, "2027-02");
    const tue = need.days.find((d) => d.date === "2027-02-02")!; // target 2, 6:00–20:30
    expect(times(tue.shifts)).toEqual(["06:00-15:00", "12:00-20:30"]);
    expect(tue).toMatchObject({ paidHours: 16.5, creditedHours: 16.5, problems: [] });
    const fri = need.days.find((d) => d.date === "2027-02-05")!; // target 3
    expect(times(fri.shifts).sort()).toEqual(["06:00-13:00", "10:00-16:00", "15:00-20:30"]);
    const sun = need.days.find((d) => d.date === "2027-02-07")!; // Sunday counts 1.5×
    expect(sun.creditedHours).toBe(sun.paidHours * 1.5);
  });

  it("does not depend on the team, their wishes or vacation", () => {
    const team = demoData("2027-02");
    expect(monthNeed(team, "2027-02").creditedHours).toBe(monthNeed(data, "2027-02").creditedHours);
  });

  it("reports days whose rules cannot be met with the shift templates", () => {
    const tight = makeData([]);
    tight.settings.maxRegularStaffPerDay = 2; // but Fri–Mon want 3 people
    const fri = monthNeed(tight, "2027-02").days.find((d) => d.date === "2027-02-05")!;
    expect(fri.problems.map((p) => p.code)).toContain("UNDERSTAFFED");
  });

  it("answers what a later start of the early shift saves", () => {
    const later = withLevers(data, { ...leversOf(data), openerLeadMinutes: 30 });
    const before = monthNeed(data, "2027-02");
    const after = monthNeed(later, "2027-02");
    const tue = (n: typeof before) => n.days.find((d) => d.date === "2027-02-02")!;
    expect(times(tue(after).shifts)).toEqual(["06:30-15:00", "12:00-20:30"]);
    expect(tue(before).paidHours - tue(after).paidHours).toBe(0.5);
    expect(yearNeed(later, 2027)).toBeLessThan(yearNeed(data, 2027));
  });
});

describe("what-if levers", () => {
  it("applies changed settings and middle shifts to the data", () => {
    const data = makeData([]);
    const levers = leversOf(data);
    levers.openingHours[0] = null;
    levers.midShifts[0].end = 17 * 60;
    applyLevers(data, levers);
    expect(data.settings.openingHours[0]).toBeNull();
    expect(data.templates.find((t) => t.id === "mittel")!.end).toBe(17 * 60);
  });

});
