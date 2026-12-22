import { describe, expect, it } from "vitest";
import { breakMinutes, monthAccount, paidMinutes } from "./hours";
import { dayInfo, resolveTemplate } from "./calendar";
import { makeData, setMonth, shift, wish } from "../test/fixtures";

describe("breaks and paid time", () => {
  const { settings } = makeData([]);

  it("deducts 30 min only from shifts longer than 8 h", () => {
    expect(paidMinutes(shift("A", "2027-02-02", "6-15"), settings)).toBe(510); // 9 h -> 8,5 h
    expect(paidMinutes(shift("A", "2027-02-02", "10-18"), settings)).toBe(480); // exactly 8 h, no break
    expect(paidMinutes(shift("A", "2027-02-02", "12-20.3"), settings)).toBe(480); // 8,5 h -> 8 h
    expect(paidMinutes(shift("A", "2027-02-02", "14-20.3"), settings)).toBe(390);
  });

  it("deducts 45 min from shifts longer than 9 h", () => {
    expect(breakMinutes(360, 990, settings)).toBe(45); // 6–16:30
    expect(paidMinutes(shift("A", "2027-02-02", "6-16.3"), settings)).toBe(585);
  });
});

describe("shift templates", () => {
  const data = makeData([]);
  const frueh = data.templates.find((t) => t.id === "frueh")!;
  const spaet = data.templates.find((t) => t.id === "spaet")!;

  it("pins Früh to opening time minus one hour prep", () => {
    expect(resolveTemplate(frueh, dayInfo(data, "2027-02-02"))).toEqual({ start: 360, end: 900 }); // Tue 6–15
    expect(resolveTemplate(frueh, dayInfo(data, "2027-02-07"))).toEqual({ start: 420, end: 900 }); // Sun 7–15
  });

  it("pins Spät to closing time plus 30 min closing duties", () => {
    expect(resolveTemplate(spaet, dayInfo(data, "2027-02-02"))).toEqual({ start: 840, end: 1230 });
  });

  it("uses special-day and holiday hours", () => {
    data.specialDays = [{ date: "2027-12-24", name: "Heiligabend", hours: { open: 480, close: 840 } }];
    data.settings.holidayHours = { "weihnachten-1": null };
    expect(resolveTemplate(spaet, dayInfo(data, "2027-12-24"))).toEqual({ start: 840, end: 870 });
    expect(dayInfo(data, "2027-12-25").hours).toBeNull();
    expect(dayInfo(data, "2027-12-26").hours).toEqual({ open: 480, close: 1200 }); // default: Sunday hours
  });
});

describe("Sunday and holiday credit", () => {
  it("counts hours on Sundays and public holidays 1.5 times", () => {
    const data = makeData([["A", "regular", 100]]);
    // Sun 7.2.2027 and Easter Monday 29.3.2027 (holiday) count 1.5×, Tue 9.2. counts normally
    setMonth(data, "2027-02", [shift("A", "2027-02-07", "10-16"), shift("A", "2027-02-09", "10-16")]);
    const feb = monthAccount(data, "2027-02", data.employees[0]);
    expect(feb).toMatchObject({ workedHours: 12, bonusHours: 3, credited: 15 });
    setMonth(data, "2027-03", [shift("A", "2027-03-29", "10-16")]);
    expect(monthAccount(data, "2027-03", data.employees[0]).credited).toBe(9);
  });

  it("can be switched off with factor 1", () => {
    const data = makeData([["A", "regular", 100]]);
    data.settings.sundayHolidayFactor = 1;
    setMonth(data, "2027-02", [shift("A", "2027-02-07", "10-16")]);
    expect(monthAccount(data, "2027-02", data.employees[0])).toMatchObject({ workedHours: 6, bonusHours: 0, credited: 6 });
  });
});

describe("monthly hours account", () => {
  it("credits vacation with monthly hours / 26 on Mon–Sat only", () => {
    const data = makeData([["A", "regular", 174]]);
    // 1.–7.2.2027 is Mon–Sun: 6 credited days
    data.wishes = [wish("A", "vacation", "2027-02-01", "2027-02-07")];
    setMonth(data, "2027-02", [shift("A", "2027-02-08", "6-15"), shift("A", "2027-02-09", "10-18")]);
    const acc = monthAccount(data, "2027-02", data.employees[0]);
    expect(acc.absenceDays).toBe(6);
    expect(acc.absenceHours).toBeCloseTo(6 * (174 / 26), 6);
    expect(acc.workedHours).toBe(16.5);
    expect(acc.diff).toBeCloseTo(16.5 + 6 * (174 / 26) - 174, 6);
  });

  it("carries the balance from month to month", () => {
    const data = makeData([["A", "regular", 17, { openingBalance: 2 }]]);
    const emp = data.employees[0];
    setMonth(data, "2027-01", [shift("A", "2027-01-04", "6-15"), shift("A", "2027-01-05", "6-15")]); // 17 h
    setMonth(data, "2027-02", [shift("A", "2027-02-01", "6-15")]); // 8,5 h
    expect(monthAccount(data, "2027-01", emp).balance).toBe(2);
    expect(monthAccount(data, "2027-02", emp).carryIn).toBe(2);
    expect(monthAccount(data, "2027-02", emp).balance).toBe(2 - 8.5);

    // A closed month is frozen …
    data.months["2027-01"].closed = true;
    data.months["2027-01"].closingBalance = { A: 5 };
    expect(monthAccount(data, "2027-02", emp).carryIn).toBe(5);
    // … and an explicit carry-in always wins.
    data.months["2027-02"].carryIn = { A: -1 };
    expect(monthAccount(data, "2027-02", emp).carryIn).toBe(-1);
  });
});
