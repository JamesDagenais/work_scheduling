import { describe, expect, it } from "vitest";
import { demoCostData, demoData } from "./demo";

describe("demo", () => {
  it("the example shop has example salaries for everyone", () => {
    const data = demoData("2027-01");
    const costs = demoCostData();
    for (const e of data.employees) expect(costs.salaries[e.id]).toBeGreaterThan(0);
  });
});
