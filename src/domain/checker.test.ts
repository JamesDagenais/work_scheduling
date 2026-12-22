import { describe, expect, it } from "vitest";
import { aloneStretches, checkMonth, uncovered, type ViolationCode } from "./checker";
import { describeViolation } from "./messages";
import type { AppData, Assignment } from "./types";
import { makeData, setMonth, shift, wish } from "../test/fixtures";

// 2.2.2027 is a Tuesday (target 2 people), 5.2.2027 a Friday (target 3).
const TUE = "2027-02-02";
const FRI = "2027-02-05";

function staff(): AppData {
  return makeData([
    ["A", "regular", 0],
    ["B", "regular", 0],
    ["C", "regular", 0],
    ["D", "regular", 0],
    ["T", "regular", 0, { inTraining: true, canOpen: false, canClose: false }],
    ["S", "student", 0],
  ]);
}

/** Day-level violations for one date, ignoring monthly-hours noise. */
function dayCodes(data: AppData, date: string, shifts: Assignment[]): ViolationCode[] {
  setMonth(data, date.slice(0, 7), shifts);
  return checkMonth(data, date.slice(0, 7)).violations
    .filter((v) => v.date === date)
    .map((v) => v.code)
    .sort();
}

describe("day rules", () => {
  it("accepts a well-staffed weekday", () => {
    expect(dayCodes(staff(), TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3")])).toEqual([]);
  });

  it("requires an opener one hour before opening", () => {
    expect(dayCodes(staff(), TUE, [shift("A", TUE, "7-15"), shift("B", TUE, "12-20.3")])).toEqual(["NO_OPENER"]);
  });

  it("requires a closer 30 min after closing", () => {
    expect(dayCodes(staff(), TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "12-20")])).toEqual(["NO_CLOSER"]);
  });

  it("does not let staff in training or students open or close", () => {
    const codes = dayCodes(staff(), TUE, [shift("T", TUE, "6-15"), shift("A", TUE, "8-16"), shift("S", TUE, "12-20.3"), shift("B", TUE, "15-20")]);
    expect(codes).toContain("NO_OPENER");
    expect(codes).toContain("NO_CLOSER");
  });

  it("only counts staff trained for opening as the opener", () => {
    const data = staff();
    data.employees.find((e) => e.id === "A")!.canOpen = false;
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3")])).toEqual(["NO_OPENER", "UNTRAINED_SHIFT"]);
  });

  it("allows training shifts next to a trained person, with a hint", () => {
    const data = staff();
    data.employees.find((e) => e.id === "C")!.canClose = false;
    setMonth(data, "2027-02", [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3"), shift("C", TUE, "15-20.3")]);
    const v = checkMonth(data, "2027-02").violations.filter((x) => x.date === TUE);
    expect(v.map((x) => x.code)).toEqual(["UNTRAINED_SHIFT"]);
    expect(v[0].severity).toBe("warning");
    expect(describeViolation(v[0], data)).toContain("nicht für die Schließung eingearbeitet");
  });

  it("lets someone in training who knows closing work late shifts without a hint", () => {
    const data = staff();
    const shifts = [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3"), shift("T", TUE, "15-20.3")];
    expect(dayCodes(data, TUE, shifts)).toEqual(["UNTRAINED_SHIFT"]);
    data.employees.find((e) => e.id === "T")!.canClose = true;
    expect(dayCodes(data, TUE, shifts)).toEqual([]);
  });

  it("finds gaps while the shop is open", () => {
    const data = staff();
    const codes = dayCodes(data, TUE, [shift("A", TUE, "6-13"), shift("B", TUE, "14-20.3")]);
    expect(codes).toContain("COVERAGE_GAP");
    const gap = checkMonth(data, "2027-02").violations.find((v) => v.code === "COVERAGE_GAP" && v.date === TUE)!;
    expect([gap.from, gap.to]).toEqual([13 * 60, 14 * 60]);
    expect(describeViolation(gap, data)).toBe("Laden unbesetzt von 13:00 bis 14:00 Uhr.");
  });

  it("requires one hour overlap at handover", () => {
    const data = staff();
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "14.3-20.3")])).toContain("HANDOVER");
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "14-20.3")])).not.toContain("HANDOVER");
  });

  it("caps regular staff at 3 per day, not counting staff in training and students", () => {
    const base = [shift("A", FRI, "6-15"), shift("B", FRI, "10-18"), shift("C", FRI, "12-20.3")];
    expect(dayCodes(staff(), FRI, [...base, shift("T", FRI, "12-18"), shift("S", FRI, "12-15")])).not.toContain("TOO_MANY_STAFF");
    expect(dayCodes(staff(), FRI, [...base, shift("D", FRI, "10-16")])).toContain("TOO_MANY_STAFF");
  });

  it("warns when someone is alone for more than 6 hours", () => {
    const data = staff();
    setMonth(data, "2027-02", [shift("A", TUE, "6-15"), shift("B", TUE, "14-20.3")]);
    const alone = checkMonth(data, "2027-02").violations.filter((v) => v.code === "ALONE_TOO_LONG");
    expect(alone).toHaveLength(1);
    expect(alone[0]).toMatchObject({ severity: "warning", employeeId: "A", from: 360, to: 840, amount: 480 });
  });

  it("counts someone in training as company, so the regular is not alone", () => {
    expect(dayCodes(staff(), TUE, [shift("A", TUE, "6-15"), shift("T", TUE, "8-14"), shift("B", TUE, "14-20.3")])).not.toContain("ALONE_TOO_LONG");
  });

  it("requires a trained colleague for the whole shift of someone in training", () => {
    const data = staff();
    // A arrives at 6:00, so T is alone from 5:00 to 6:00
    const shifts = [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3"), shift("T", TUE, "5-9")];
    expect(dayCodes(data, TUE, shifts)).toContain("NO_BUDDY");
    const v = checkMonth(data, "2027-02").violations.find((x) => x.code === "NO_BUDDY")!;
    expect(v).toMatchObject({ severity: "error", employeeId: "T", from: 5 * 60, to: 6 * 60, amount: 60 });
    expect(describeViolation(v, data)).toBe("T ist in Einarbeitung und von 05:00 bis 06:00 Uhr ohne eingearbeitete Kraft.");
    // a working student is no buddy
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "12-20.3"), shift("S", TUE, "15-20.3"), shift("T", TUE, "15-20.3")])).not.toContain("NO_BUDDY");
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15"), shift("B", TUE, "12-17"), shift("S", TUE, "15-20.3"), shift("T", TUE, "15-20.3")])).toContain("NO_BUDDY");
  });

  it("warns when a busy day has fewer people than the target", () => {
    expect(dayCodes(staff(), FRI, [shift("A", FRI, "6-15"), shift("B", FRI, "12-20.3")])).toEqual(["UNDERSTAFFED"]);
    const trained = staff();
    trained.employees.find((e) => e.id === "T")!.canClose = true;
    expect(dayCodes(trained, FRI, [shift("A", FRI, "6-15"), shift("B", FRI, "12-20.3"), shift("T", FRI, "15-20.3")])).toEqual([]);
  });

  it("flags shifts on days the shop is closed", () => {
    const data = staff();
    data.specialDays = [{ date: TUE, name: "Inventur", hours: null }];
    expect(dayCodes(data, TUE, [shift("A", TUE, "6-15")])).toEqual(["SHIFT_ON_CLOSED_DAY"]);
    expect(dayCodes(data, TUE, [])).toEqual([]);
  });
});

describe("employee rules", () => {
  function empCodes(data: AppData, shifts: Assignment[], month = "2027-02"): ViolationCode[] {
    setMonth(data, month, shifts);
    return checkMonth(data, month).violations
      .filter((v) => v.employeeId === "A" && v.code !== "HOURS_RANGE" && v.code !== "ALONE_TOO_LONG" && v.code !== "HANDOVER")
      .map((v) => v.code);
  }

  it("limits paid work to 10 hours a day", () => {
    expect(empCodes(staff(), [shift("A", TUE, "6-17")])).toEqual(["MAX_DAILY_WORK"]); // 11 h − 45 min
    expect(empCodes(staff(), [shift("A", TUE, "6-16.3")])).toEqual([]); // 10,5 h − 45 min = 9,75 h
  });

  it("requires 11 hours rest between shifts", () => {
    expect(empCodes(staff(), [shift("A", "2027-02-02", "14-20.3"), shift("A", "2027-02-03", "6-15")])).toEqual(["MIN_REST"]);
    expect(empCodes(staff(), [shift("A", "2027-02-02", "12-20.3"), shift("A", "2027-02-03", "10-18")])).toEqual([]);
  });

  it("allows at most 6 days in a row", () => {
    const days = (n: number) => Array.from({ length: n }, (_, i) => shift("A", `2027-02-${String(i + 1).padStart(2, "0")}`, "10-18"));
    expect(empCodes(staff(), days(6))).toEqual([]);
    const seven = staff();
    setMonth(seven, "2027-02", days(7));
    const v = checkMonth(seven, "2027-02").violations.find((x) => x.code === "MAX_CONSECUTIVE")!;
    expect(v.date).toBe("2027-02-07");
  });

  it("counts consecutive days and rest across the month boundary", () => {
    const data = staff();
    setMonth(data, "2027-01", ["26", "27", "28", "29", "30", "31"].map((d) => shift("A", `2027-01-${d}`, "14-20.3")));
    const codes = empCodes(data, [shift("A", "2027-02-01", "6-15")]);
    expect(codes.sort()).toEqual(["MAX_CONSECUTIVE", "MIN_REST"]);
  });

  it("flags two shifts on one day", () => {
    expect(empCodes(staff(), [shift("A", TUE, "6-10"), shift("A", TUE, "15-20.3")])).toContain("DOUBLE_SHIFT");
  });

  it("never schedules over vacation or sick days", () => {
    const data = staff();
    data.wishes = [wish("A", "vacation", "2027-02-01", "2027-02-07", { hard: false })];
    expect(empCodes(data, [shift("A", TUE, "6-15")])).toEqual(["ABSENCE_CONFLICT"]);
    const v = checkMonth(data, "2027-02").violations.find((x) => x.code === "ABSENCE_CONFLICT")!;
    expect(v.severity).toBe("error");
  });

  it("treats hard wishes as errors and soft wishes as warnings", () => {
    const hard = staff();
    hard.wishes = [wish("A", "off", "2027-02-13", "2027-02-13", { note: "Arzttermin" })];
    setMonth(hard, "2027-02", [shift("A", "2027-02-13", "6-15")]);
    const v = checkMonth(hard, "2027-02").violations.find((x) => x.code === "WISH_OFF")!;
    expect(v.severity).toBe("error");
    expect(describeViolation(v, hard)).toBe("A: Wunsch „Frei“ (Arzttermin) nicht erfüllt.");

    const soft = staff();
    soft.wishes = [wish("A", "off", "2027-02-13", "2027-02-13", { hard: false })];
    setMonth(soft, "2027-02", [shift("A", "2027-02-13", "6-15")]);
    expect(checkMonth(soft, "2027-02").violations.find((x) => x.code === "WISH_OFF")!.severity).toBe("warning");
  });

  it("supports 'no evenings in the second week of February'", () => {
    const data = staff();
    data.wishes = [wish("A", "notAfter", "2027-02-08", "2027-02-14", { time: 17 * 60 })];
    expect(empCodes(data, [shift("A", "2027-02-09", "12-20.3")])).toEqual(["WISH_TIME"]);
    expect(empCodes(data, [shift("A", "2027-02-09", "6-15")])).toEqual([]);
    expect(empCodes(data, [shift("A", "2027-02-16", "12-20.3")])).toEqual([]);
  });

  it("supports wishes limited to weekdays", () => {
    const data = staff();
    data.wishes = [wish("A", "off", "2027-02-01", "2027-02-28", { weekdays: [3] })]; // Wednesdays
    expect(empCodes(data, [shift("A", "2027-02-03", "6-15")])).toEqual(["WISH_OFF"]);
    expect(empCodes(data, [shift("A", "2027-02-04", "6-15")])).toEqual([]);
  });

  it("checks wishes for a kind of shift", () => {
    const data = staff();
    data.wishes = [wish("A", "midShift", "2027-02-08", "2027-02-14")];
    expect(empCodes(data, [shift("A", "2027-02-09", "10-18")])).toEqual([]);
    expect(empCodes(data, [])).toEqual([]); // days off are fine in a longer period
    expect(empCodes(data, [shift("A", "2027-02-09", "6-15")])).toEqual(["WISH_SHIFT"]);
    data.wishes = [wish("A", "midShift", "2027-02-09")];
    expect(empCodes(data, [])).toEqual(["WISH_SHIFT"]); // a single day means working that day
    data.wishes.push(wish("A", "sick", "2027-02-09"));
    expect(empCodes(data, [])).toEqual([]);
  });

  it("reports shifts outside someone's fixed times", () => {
    const data = staff();
    data.employees.find((e) => e.id === "A")!.fixedTimes = [
      { weekday: 0, shift: "hours", start: 13 * 60, end: 20 * 60 }, { weekday: 3, shift: "late", start: 0, end: 0 },
    ];
    expect(empCodes(data, [shift("A", "2027-02-07", "13-20")])).toEqual([]); // Sunday
    expect(empCodes(data, [shift("A", "2027-02-03", "14-20.3")])).toEqual([]); // Wednesday, late
    expect(empCodes(data, [])).toEqual([]); // only a limit: nothing has to be planned
    expect(empCodes(data, [shift("A", "2027-02-07", "10-18")])).toEqual(["FIXED_TIMES"]);
    expect(empCodes(data, [shift("A", "2027-02-03", "6-15")])).toEqual(["FIXED_TIMES"]);
    setMonth(data, "2027-02", [shift("A", "2027-02-04", "6-15")]);
    const v = checkMonth(data, "2027-02").violations.find((x) => x.code === "FIXED_TIMES")!;
    expect(describeViolation(v, data)).toBe("A arbeitet nur Mi Spät, So 13–20, ist aber 06:00–15:00 Uhr eingeplant.");
  });

  it("checks the month's hours against the contract with ±10 h tolerance", () => {
    const data = makeData([["A", "regular", 25]]);
    setMonth(data, "2027-02", [shift("A", "2027-02-01", "6-15"), shift("A", "2027-02-02", "6-15")]); // 17 h
    expect(checkMonth(data, "2027-02").violations.some((v) => v.code === "HOURS_RANGE")).toBe(false);
    setMonth(data, "2027-02", [shift("A", "2027-02-01", "6-15")]); // 8,5 h -> −16,5
    const v = checkMonth(data, "2027-02").violations.find((x) => x.code === "HOURS_RANGE")!;
    expect(v.amount).toBeCloseTo(-16.5);
    expect(describeViolation(v, data)).toBe("A: −16,5 Std. gegenüber Soll 25 Std. (erlaubt ±10).");
  });
});

describe("helpers", () => {
  it("computes uncovered stretches", () => {
    expect(uncovered([{ start: 360, end: 780 }, { start: 840, end: 1230 }], 420, 1200)).toEqual([{ from: 780, to: 840 }]);
    expect(uncovered([], 420, 1200)).toEqual([{ from: 420, to: 1200 }]);
  });

  it("merges alone stretches of the same person", () => {
    const s = [shift("A", TUE, "6-15"), shift("S", TUE, "8-9"), shift("B", TUE, "14-20.3")];
    expect(aloneStretches(s, 360, 1230).map((x) => [x.shift.employeeId, x.from, x.to])).toEqual([
      ["A", 360, 480],
      ["A", 540, 840],
      ["B", 900, 1230],
    ]);
  });
});
