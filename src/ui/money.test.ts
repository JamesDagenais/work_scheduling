import { describe, expect, it } from "vitest";
import { amountText, euro, parseAmount, signedEuro } from "./money";

describe("euro amounts", () => {
  it("formats German style", () => {
    expect(euro(18450.4).replace(/\s/g, " ")).toBe("18.450 €");
    expect(signedEuro(-360.2).replace(/\s/g, " ")).toBe("−360 €");
    expect(amountText(2900)).toBe("2.900");
  });

  it("reads what people type into the salary field", () => {
    expect(parseAmount("2.900")).toBe(2900);
    expect(parseAmount("2900,50 €")).toBe(2900.5);
    expect(parseAmount("2900.5")).toBe(2900.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeUndefined();
  });
});
