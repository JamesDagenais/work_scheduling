import { describe, expect, it } from "vitest";
import { isEncryptedData, newVaultKey, openWithKey, seal, unlock, WrongPasswordError } from "./vault";

describe("encrypted cost data", () => {
  it("can only be read with the right password", async () => {
    const key = await newVaultKey("geheim");
    const vault = await seal(key, { salaries: { e1: 2900 } });
    expect(isEncryptedData(vault)).toBe(true);
    expect(JSON.stringify(vault)).not.toContain("2900");
    expect((await unlock(vault, "geheim")).content).toEqual({ salaries: { e1: 2900 } });
    await expect(unlock(vault, "falsch")).rejects.toBeInstanceOf(WrongPasswordError);
  });

  it("uses a fresh nonce each time and keeps working with the same key", async () => {
    const key = await newVaultKey("geheim");
    const a = await seal(key, { n: 1 });
    const b = await seal(key, { n: 2 });
    expect(a.iv).not.toBe(b.iv);
    expect(a.salt).toBe(b.salt);
    expect(await openWithKey(b, key)).toEqual({ n: 2 });
  });
});
