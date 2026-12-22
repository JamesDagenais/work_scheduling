// The Anthropic API key lives only in this browser (localStorage), never in the plan
// file: the file is opened by other people too.

const KEY = "dienstplaner.anthropic-api-key";

export function loadApiKey(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveApiKey(key: string): void {
  localStorage.setItem(KEY, key.trim());
}

export function forgetApiKey(): void {
  localStorage.removeItem(KEY);
}
