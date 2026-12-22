import { describe, expect, it } from "vitest";
import { compactDays, emptyOpenDays, withoutEmptyDayNoise } from "./summary";
import { checkMonth } from "./checker";
import { makeData, setMonth, shift } from "../test/fixtures";

describe("problem summary", () => {
  it("writes day lists compactly", () => {
    expect(compactDays(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-07", "2027-01-09", "2027-01-10"])).toBe("1.–3., 7., 9.–10.");
    expect(compactDays([])).toBe("");
  });

  it("collapses the errors of completely empty days", () => {
    const data = makeData([["A", "regular", 0], ["B", "regular", 0], ["T", "regular", 0, { inTraining: true }]]);
    setMonth(data, "2027-02", [shift("A", "2027-02-02", "6-15"), shift("B", "2027-02-02", "12-20.3"), shift("T", "2027-02-03", "6-15")]);
    const empty = emptyOpenDays(data, "2027-02");
    expect(empty).toHaveLength(27); // someone in training alone does not count as staffed
    expect(empty).not.toContain("2027-02-02");
    const rest = withoutEmptyDayNoise(checkMonth(data, "2027-02").violations, empty);
    expect(rest.filter((v) => v.date && v.date !== "2027-02-02" && ["NO_OPENER", "NO_CLOSER", "COVERAGE_GAP"].includes(v.code))).toEqual([]);
  });
});
