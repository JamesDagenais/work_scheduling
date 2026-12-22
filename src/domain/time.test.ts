import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysOfMonth, formatHours, formatSignedHours, parseTime, shiftLabel, weekdayOf } from "./time";
import { berlinHolidays, easterSunday, holidayOn } from "./holidays";

describe("time", () => {
  it("parses the short notation", () => {
    expect(parseTime("6")).toBe(360);
    expect(parseTime("20.3")).toBe(1230);
    expect(parseTime("20.30")).toBe(1230);
    expect(parseTime("14:15")).toBe(855);
    expect(parseTime("25")).toBeNull();
    expect(parseTime("12:60")).toBeNull();
    expect(parseTime("abc")).toBeNull();
  });

  it("formats shifts compactly", () => {
    expect(shiftLabel(360, 900)).toBe("6–15");
    expect(shiftLabel(840, 1230)).toBe("14–20:30");
  });

  it("formats hours with German decimal comma", () => {
    expect(formatHours(174 / 26)).toBe("6,69");
    expect(formatSignedHours(-2.5)).toBe("−2,5");
    expect(formatSignedHours(3)).toBe("+3");
  });

  it("handles month boundaries, leap years and weekdays", () => {
    expect(daysOfMonth("2028-02")).toHaveLength(29);
    expect(daysOfMonth("2027-02")).toHaveLength(28);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-10-01")).toBe(4);
    expect(weekdayOf("2026-11-01")).toBe(0);
  });
});

describe("Berlin public holidays", () => {
  it("computes Easter", () => {
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
  });

  it("lists the ten Berlin holidays including Frauentag", () => {
    const dates = berlinHolidays(2027).map((h) => h.date);
    expect(dates).toEqual([
      "2027-01-01", "2027-03-08", "2027-03-26", "2027-03-29", "2027-05-01",
      "2027-05-06", "2027-05-17", "2027-10-03", "2027-12-25", "2027-12-26",
    ]);
    expect(holidayOn("2027-03-08")?.name).toBe("Internationaler Frauentag");
    expect(holidayOn("2027-03-09")).toBeUndefined();
  });
});
