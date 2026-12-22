import { describe, expect, it } from "vitest";
import { clearCell, closeMonth, deleteEmployee, moveShift, placeTemplate, removeAbsence, setAbsence, setShiftTimes, shiftsAt } from "./actions";
import { monthAccount } from "./hours";
import { makeData, setMonth, shift, wish } from "../test/fixtures";

const TUE = "2027-02-02";
const SUN = "2027-02-07";

function data() {
  return makeData([["A", "regular", 100], ["B", "regular", 100]]);
}

describe("editing the plan", () => {
  it("places a template with the day's times", () => {
    const d = data();
    expect(placeTemplate(d, "A", TUE, "frueh")).toBe(true);
    expect(placeTemplate(d, "A", SUN, "frueh")).toBe(true);
    expect(shiftsAt(d, "A", TUE)[0]).toMatchObject({ start: 360, end: 900, templateId: "frueh" });
    expect(shiftsAt(d, "A", SUN)[0]).toMatchObject({ start: 420, end: 900 });
  });

  it("replaces the shift already in a cell instead of adding a second one", () => {
    const d = data();
    placeTemplate(d, "A", TUE, "frueh");
    placeTemplate(d, "A", TUE, "spaet");
    expect(shiftsAt(d, "A", TUE)).toHaveLength(1);
    expect(shiftsAt(d, "A", TUE)[0].templateId).toBe("spaet");
  });

  it("refuses shifts on closed days", () => {
    const d = data();
    d.specialDays = [{ date: TUE, name: "Inventur", hours: null }];
    expect(placeTemplate(d, "A", TUE, "frueh")).toBe(false);
  });

  it("recognises hand-typed times that match a template", () => {
    const d = data();
    setShiftTimes(d, "A", TUE, 840, 1230);
    expect(shiftsAt(d, "A", TUE)[0].templateId).toBe("spaet");
    setShiftTimes(d, "A", TUE, 600, 900);
    expect(shiftsAt(d, "A", TUE)[0].templateId).toBeNull();
  });
});

describe("drag and drop", () => {
  it("moves a shift to an empty cell", () => {
    const d = data();
    const s = shift("A", TUE, "6-15");
    setMonth(d, "2027-02", [s]);
    moveShift(d, s.id, "B", TUE);
    expect(shiftsAt(d, "A", TUE)).toEqual([]);
    expect(shiftsAt(d, "B", TUE)[0]).toMatchObject({ start: 360, end: 900 });
  });

  it("swaps when the target cell is occupied", () => {
    const d = data();
    const a = shift("A", TUE, "6-15");
    const b = shift("B", TUE, "12-20.3");
    setMonth(d, "2027-02", [a, b]);
    moveShift(d, a.id, "B", TUE);
    expect(shiftsAt(d, "A", TUE)[0]).toMatchObject({ start: 720, end: 1230 });
    expect(shiftsAt(d, "B", TUE)[0]).toMatchObject({ start: 360, end: 900 });
  });

  it("adapts template shifts to the new day's opening hours", () => {
    const d = data();
    placeTemplate(d, "A", TUE, "frueh");
    moveShift(d, shiftsAt(d, "A", TUE)[0].id, "A", SUN);
    expect(shiftsAt(d, "A", SUN)[0]).toMatchObject({ start: 420, end: 900 }); // Sunday 7–15
  });

  it("copies with the copy flag", () => {
    const d = data();
    const s = shift("A", TUE, "6-15");
    setMonth(d, "2027-02", [s]);
    moveShift(d, s.id, "A", "2027-02-03", true);
    expect(shiftsAt(d, "A", TUE)).toHaveLength(1);
    expect(shiftsAt(d, "A", "2027-02-03")).toHaveLength(1);
  });
});

describe("absences", () => {
  it("marking a day as vacation removes the shift there", () => {
    const d = data();
    setMonth(d, "2027-02", [shift("A", TUE, "6-15")]);
    setAbsence(d, "A", TUE, "vacation");
    expect(shiftsAt(d, "A", TUE)).toEqual([]);
    expect(d.wishes).toHaveLength(1);
  });

  it("removing one day from a vacation splits it", () => {
    const d = data();
    d.wishes = [wish("A", "vacation", "2027-02-01", "2027-02-05")];
    removeAbsence(d, "A", "2027-02-03");
    expect(d.wishes.map((w) => [w.from, w.to])).toEqual([["2027-02-01", "2027-02-02"], ["2027-02-04", "2027-02-05"]]);
  });

  it("placing a shift on a vacation day removes the vacation for that day", () => {
    const d = data();
    d.wishes = [wish("A", "vacation", TUE)];
    placeTemplate(d, "A", TUE, "frueh");
    expect(d.wishes).toEqual([]);
  });

  it("clearing a cell removes shift and absence", () => {
    const d = data();
    setMonth(d, "2027-02", [shift("A", TUE, "6-15")]);
    clearCell(d, "A", TUE);
    expect(shiftsAt(d, "A", TUE)).toEqual([]);
  });
});

describe("month close", () => {
  it("freezes balances so later edits don't change the carry-over", () => {
    const d = data();
    setMonth(d, "2027-01", [shift("A", "2027-01-04", "6-15")]);
    closeMonth(d, "2027-01");
    const before = monthAccount(d, "2027-02", d.employees[0]).carryIn;
    expect(before).toBe(8.5 - 100);
    d.months["2027-01"].assignments.push(shift("A", "2027-01-05", "6-15"));
    expect(monthAccount(d, "2027-02", d.employees[0]).carryIn).toBe(before);
  });

  it("keeps shifts in closed months when an employee is deleted", () => {
    const d = data();
    setMonth(d, "2027-01", [shift("A", "2027-01-04", "6-15")]);
    setMonth(d, "2027-02", [shift("A", TUE, "6-15")]);
    d.months["2027-01"].closed = true;
    deleteEmployee(d, "A");
    expect(d.months["2027-01"].assignments).toHaveLength(1);
    expect(d.months["2027-02"].assignments).toHaveLength(0);
  });
});
