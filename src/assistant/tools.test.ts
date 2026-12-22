import { describe, expect, it } from "vitest";
import { demoData } from "../domain/demo";
import { Pseudonyms } from "./people";
import { applyChanges, describeChange, invertChanges, runTool, staleReason, type Change, type ToolContext } from "./tools";

function setup() {
  const data = demoData("2027-01");
  const codes = new Pseudonyms();
  codes.sync(data.employees);
  const ctx: ToolContext = { data, codes, changes: [] as Change[] };
  return { data, codes, ctx };
}

const wish = (over: Record<string, unknown> = {}) => ({
  person: "P1", kind: "off", from: "2027-01-06", to: "2027-01-07", time: null, binding: true, weekdays: [], note: "", ...over,
});

describe("assistant tools", () => {
  it("proposes a wish without changing the plan", () => {
    const { data, ctx } = setup();
    const before = data.wishes.length;
    const out = runTool("add_wish", wish(), ctx);
    expect(out.isError).toBe(false);
    expect(data.wishes.length).toBe(before);
    expect(ctx.changes).toHaveLength(1);
    expect(describeChange(ctx.changes[0], data)).toEqual({
      action: "Neu", who: "Anna Becker", what: "Frei · Mi, 06.01. – Do, 07.01.2027 · verbindlich",
    });
  });

  it("applies the collected changes", () => {
    const { data, ctx } = setup();
    runTool("add_wish", wish({ person: "P2", kind: "notBefore", time: "10:00", from: "2027-01-17", to: "2027-01-19" }), ctx);
    runTool("set_preference", { person: "P4", preference: "late" }, ctx);
    expect(staleReason(data, ctx.changes)).toBeNull();
    applyChanges(data, ctx.changes);
    const added = data.wishes.at(-1)!;
    expect(added).toMatchObject({ employeeId: "e2", kind: "notBefore", time: 600, from: "2027-01-17", to: "2027-01-19", hard: true });
    expect(data.employees.find((e) => e.id === "e4")!.preference).toBe("late");
    expect(staleReason(data, ctx.changes)).toBe("Schon übernommen.");
  });

  it("records middle shifts as a wish and as a preference", () => {
    const { data, ctx } = setup();
    expect(runTool("add_wish", wish({ person: "P2", kind: "midShift", to: "2027-01-06" }), ctx).isError).toBe(false);
    expect(runTool("set_preference", { person: "P4", preference: "mid" }, ctx).isError).toBe(false);
    applyChanges(data, ctx.changes);
    expect(data.wishes.at(-1)).toMatchObject({ employeeId: "e2", kind: "midShift", from: "2027-01-06", to: "2027-01-06" });
    expect(data.employees.find((e) => e.id === "e4")!.preference).toBe("mid");
    expect(describeChange(ctx.changes[1], data).what).toContain("Mittelschicht");
  });

  it("undoes exactly the changes it made", () => {
    const { data, ctx } = setup();
    const before = structuredClone(data);
    runTool("add_wish", wish({ person: "P2" }), ctx);
    runTool("set_preference", { person: "P4", preference: "late" }, ctx);
    applyChanges(data, ctx.changes);
    const undo = invertChanges(ctx.changes);
    expect(staleReason(data, undo)).toBeNull();
    applyChanges(data, undo);
    expect(data.wishes).toEqual(before.wishes);
    expect(data.employees).toEqual(before.employees);
  });

  it("refuses to undo a wish that was changed since", () => {
    const { data, ctx } = setup();
    runTool("add_wish", wish(), ctx);
    applyChanges(data, ctx.changes);
    data.wishes.at(-1)!.to = "2027-01-09";
    expect(staleReason(data, invertChanges(ctx.changes))).toMatch(/geändert/);
  });

  it("reports wrong input back to the model", () => {
    const { ctx } = setup();
    expect(runTool("add_wish", wish({ person: "P99" }), ctx)).toMatchObject({ isError: true });
    expect(runTool("add_wish", wish({ kind: "notAfter" }), ctx).content).toMatch(/needs a time/);
    expect(runTool("add_wish", wish({ to: "2027-01-02" }), ctx).content).toMatch(/before/);
    expect(runTool("add_wish", wish({ from: "2027-02-30" }), ctx).content).toMatch(/valid date/);
    expect(runTool("add_wish", wish({ from: "2027-01-06", to: "2027-01-06", weekdays: ["Mo"] }), ctx).content).toMatch(/weekdays/);
    expect(ctx.changes).toHaveLength(0);
  });

  it("does not touch closed months", () => {
    const { data, ctx } = setup();
    data.months["2027-01"] = { month: "2027-01", assignments: [], carryIn: {}, closed: true, closingBalance: {} };
    expect(runTool("add_wish", wish(), ctx).content).toMatch(/closed/);
  });

  it("lists wishes with codes, then changes and deletes them", () => {
    const { data, ctx } = setup();
    data.wishes.push({ id: "w-x", employeeId: "e3", from: "2027-01-12", to: "2027-01-16", kind: "vacation", time: null, hard: true, weekdays: [], note: "mit Ben abgesprochen" });
    const list = runTool("list_wishes", { from: "2027-01-01", to: "2027-01-31", person: "P3" }, ctx).content;
    expect(list).toMatch(/^W\d+ · P3 · vacation · 2027-01-12 to 2027-01-16 · binding · note: mit P2 abgesprochen$/m);
    expect(list).not.toMatch(/Ben|Clara/);
    const code = list.split(" · ")[0];

    expect(runTool("update_wish", { wish: code, ...wish({ person: "P3", kind: "vacation", from: "2027-01-12", to: "2027-01-19", note: "" }) }, ctx).isError).toBe(false);
    expect(runTool("delete_wish", { wish: code }, ctx).isError).toBe(false);
    expect(runTool("delete_wish", { wish: "W99" }, ctx).isError).toBe(true);
    expect(ctx.changes.map((c) => c.type)).toEqual(["updateWish", "deleteWish"]);
  });

  it("lists shifts per day without names", () => {
    const { data, ctx } = setup();
    data.wishes = data.wishes.filter((w) => w.employeeId !== "e1");
    data.wishes.push({ id: "w-sick", employeeId: "e2", from: "2027-01-10", to: "2027-01-10", kind: "sick", time: null, hard: true, weekdays: [], note: "" });
    data.months["2027-01"] = {
      month: "2027-01", carryIn: {}, closed: false, closingBalance: {},
      assignments: [{ id: "s1", employeeId: "e1", date: "2027-01-09", start: 360, end: 900, templateId: "frueh", locked: false }],
    };
    const out = runTool("list_shifts", { from: "2027-01-09", to: "2027-01-10", person: null }, ctx).content;
    expect(out).toMatch(/^2027-01-09 \(Sa\): P1 06:00–15:00 \(Früh\)( · absent: [^\n]*)?$/m);
    expect(out).toMatch(/^2027-01-10 \(So\): no shifts planned · absent: (.*, )?P2 krank/m);
  });
});
