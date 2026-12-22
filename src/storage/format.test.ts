import { describe, expect, it } from "vitest";
import { FileFormatError, parse, serialize } from "./format";
import { demoData } from "../domain/demo";
import { setMonth, shift } from "../test/fixtures";

const examplePlan = () => setMonth(demoData("2026-11"), "2026-11", [shift("e1", "2026-11-02", "6-15"), shift("e2", "2026-11-02", "12-20.3")]);

describe("data file", () => {
  it("round-trips all data", () => {
    const data = examplePlan();
    expect(parse(serialize(data))).toEqual(data);
  });

  it("rejects files that are not plans", () => {
    expect(() => parse("hello")).toThrow(FileFormatError);
    expect(() => parse(JSON.stringify({ foo: 1 }))).toThrow("keine Dienstplan-Datei");
    expect(() => parse(JSON.stringify({ format: "dienstplaner", version: 999 }))).toThrow("neueren Version");
  });

  it("keeps the encrypted cost data and drops anything that is not", () => {
    const vault = { v: 1, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
    const text = serialize({ ...examplePlan(), costVault: vault as never });
    expect(parse(text).costVault).toEqual(vault);
    expect(parse(text.replace('"v": 1', '"v": 9')).costVault).toBeNull();
    const old = JSON.parse(text);
    delete old.costVault;
    delete old.settings.sundayHolidayFactor;
    const loaded = parse(JSON.stringify(old));
    expect(loaded.costVault).toBeNull();
    expect(loaded.settings.sundayHolidayFactor).toBe(1.5);
  });

  it("turns the old Azubi type into regular staff in training", () => {
    const old = JSON.parse(serialize(examplePlan()));
    old.version = 1;
    old.employees[0].kind = "trainee";
    delete old.employees[0].inTraining;
    old.employees[1].kind = "regular";
    delete old.employees[1].inTraining;
    const loaded = parse(JSON.stringify(old));
    expect(loaded.employees[0]).toMatchObject({ kind: "regular", inTraining: true });
    expect(loaded.employees[1]).toMatchObject({ kind: "regular", inTraining: false });
  });

  it("fills in settings added after the file was written", () => {
    const data = examplePlan();
    const old = JSON.parse(serialize(data));
    delete old.settings.maxAloneMinutes;
    delete old.months["2026-11"].closingBalance;
    delete old.employees[0].preference;
    delete old.employees[0].fixedTimes;
    const loaded = parse(JSON.stringify(old));
    expect(loaded.settings.maxAloneMinutes).toBe(360);
    expect(loaded.employees[0].preference).toBe("none");
    expect(loaded.employees[0].fixedTimes).toEqual([]);
    expect(loaded.employees[0].name).toBe(data.employees[0].name);
    expect(loaded.months["2026-11"].closingBalance).toEqual({});
  });
});
