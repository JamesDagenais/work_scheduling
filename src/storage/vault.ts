// Confidential data (salaries) is stored encrypted inside the plan file: anyone can open
// the plan, but only someone with the password can read the costs.
// AES-GCM with a key derived from the password (PBKDF2), both from the browser's WebCrypto.

import type { EncryptedData } from "../domain/types";

const ITERATIONS = 250_000;

export interface VaultKey {
  key: CryptoKey;
  salt: Uint8Array;
}

export class WrongPasswordError extends Error {
  constructor() {
    super("Falsches Passwort.");
  }
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** A fresh key for a new password. */
export async function newVaultKey(password: string): Promise<VaultKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await derive(password, salt), salt };
}

export async function seal(vaultKey: VaultKey, content: unknown): Promise<EncryptedData> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(content));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey.key, plain));
  return { v: 1, salt: toBase64(vaultKey.salt), iv: toBase64(iv), data: toBase64(cipher) };
}

/** Decrypts with a key that is already known (e.g. after undo restored an older copy). */
export async function openWithKey(vault: EncryptedData, vaultKey: VaultKey): Promise<unknown> {
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(vault.iv) as BufferSource }, vaultKey.key, fromBase64(vault.data) as BufferSource);
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new WrongPasswordError();
  }
}

/** Unlocks with the password; throws WrongPasswordError if it does not fit. */
export async function unlock(vault: EncryptedData, password: string): Promise<{ vaultKey: VaultKey; content: unknown }> {
  const salt = fromBase64(vault.salt);
  const vaultKey = { key: await derive(password, salt), salt };
  return { vaultKey, content: await openWithKey(vault, vaultKey) };
}

export function isEncryptedData(value: unknown): value is EncryptedData {
  const v = value as EncryptedData | null;
  return !!v && typeof v === "object" && v.v === 1 && typeof v.salt === "string" && typeof v.iv === "string" && typeof v.data === "string";
}
