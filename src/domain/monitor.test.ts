import { describe, expect, it } from "vitest";
import { absenceYear, costAlerts, teamBalance, trend } from "./monitor";
import { defaultCostData } from "./costs";
import { makeData, setMonth, shift, wish } from "../test/fixtures";

// 2027-02-01 is a Monday; A has 17 contract hours, two 8,5 h shifts = 17 h.
const costs = { ...defaultCostData(), salaries: { A: 1700 } }; // regular, +21 % -> 2057 € / 17 h = 121 €/h

describe("hour accounts", () => {
  it("shows each balance with its euro value and flags it beyond the allowed deviation", () => {
    const data = makeData([["A", "regular", 17, { openingBalance: 12 }], ["B", "regular", 17]]);
    setMonth(data, "2027-02", [shift("A", "2027-02-01", "6-15"), shift("A", "2027-02-02", "6-15")]);
    const t = teamBalance(data, "2027-02", data.employees, costs);
    expect(t.people[0].account.balance).toBe(12);
    expect(t.people[0].value).toBeCloseTo(12 * 121);
    expect(t.people[0].outside).toBe(true); // tolerance 10 h
    expect(t.people[1].account.balance).toBe(-17);
    expect(t.people[1].value).toBeNull(); // no salary
    expect(t.balance).toBe(-5);
  });
});

describe("trend", () => {
  it("lists only planned months, oldest first, with the balance carried on", () => {
    const data = makeData([["A", "regular", 17]]);
    setMonth(data, "2027-01", [shift("A", "2027-01-04", "6-15"), shift("A", "2027-01-05", "6-15"), shift("A", "2027-01-06", "10-14")]);
    setMonth(data, "2027-02", [shift("A", "2027-02-01", "6-15"), shift("A", "2027-02-02", "6-15")]);
    const rows = trend(data, "2027-03", data.employees, costs);
    expect(rows.map((r) => [r.month, r.diff, r.balance])).toEqual([["2027-01", 4, 4], ["2027-02", 0, 4]]);
    expect(rows[1].balanceValue).toBeCloseTo(4 * 121);
  });

  it("counts the Sunday/holiday credit separately", () => {
    const data = makeData([["A", "regular", 17]]);
    setMonth(data, "2027-02", [shift("A", "2027-02-07", "8-14")]); // Sunday, 6 h count 9 h
    expect(trend(data, "2027-02", data.employees, null)[0]).toMatchObject({ workedHours: 6, bonusHours: 3 });
  });
});

describe("vacation and sick days", () => {
  it("counts days on credited weekdays per year and month and what is left", () => {
    const data = makeData([["A", "regular", 100, { vacationDays: 24 }], ["B", "regular", 100]]);
    data.wishes = [
      wish("A", "vacation", "2027-02-01", "2027-02-07"), // Mon–Sun: 6 credited days
      wish("A", "vacation", "2027-08-02", "2027-08-03"),
      wish("A", "sick", "2027-02-10"),
      wish("A", "vacation", "2026-12-28", "2026-12-31"), // last year
    ];
    const [a, b] = absenceYear(data, "2027-02", data.employees);
    expect(a).toMatchObject({ vacationTaken: 8, vacationLeft: 16, sickDays: 1, monthVacation: 6, monthSick: 1 });
    expect(b.vacationLeft).toBeNull();
  });
});

describe("alerts", () => {
  it("warns about balances, open vacation late in the year and missing entitlements", () => {
    const data = makeData([["A", "regular", 17, { openingBalance: 30, vacationDays: 24 }], ["B", "regular", 17]]);
    setMonth(data, "2027-11", [shift("A", "2027-11-01", "6-15"), shift("A", "2027-11-02", "6-15"), shift("B", "2027-11-03", "6-15"), shift("B", "2027-11-04", "6-15")]);
    const month = "2027-11";
    const absences = absenceYear(data, month, data.employees);
    const texts = costAlerts(data, month, teamBalance(data, month, data.employees, costs), absences).map((a) => a.text);
    expect(texts).toEqual([
      expect.stringMatching(/^A hat 30 Plusstunden \(≈ 3\.630 €\)/),
      "Noch 24 Urlaubstage offen bis Jahresende: A 24.",
      "Urlaubsanspruch fehlt für B – bei der Person eintragen.",
    ]);
  });

  it("says nothing about open vacation before October", () => {
    const data = makeData([["A", "regular", 17, { vacationDays: 24 }]]);
    setMonth(data, "2027-05", [shift("A", "2027-05-03", "6-15"), shift("A", "2027-05-04", "6-15")]);
    const absences = absenceYear(data, "2027-05", data.employees);
    expect(costAlerts(data, "2027-05", teamBalance(data, "2027-05", data.employees, null), absences)).toEqual([]);
  });
});
