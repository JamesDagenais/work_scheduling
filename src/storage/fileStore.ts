// Saving to a real file on disk via the browser's File System Access API (Edge/Chrome).
// Fallback when that is blocked: keep a working copy in the browser and offer download/upload.

import type { AppData } from "../domain/types";
import { parse, serialize } from "./format";

interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface FilePickerWindow {
  showSaveFilePicker(options: { suggestedName?: string; types?: PickerType[] }): Promise<FileSystemFileHandle>;
  showOpenFilePicker(options: { types?: PickerType[]; multiple?: boolean }): Promise<FileSystemFileHandle[]>;
}
interface PermissionHandle {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
}

const TYPES: PickerType[] = [{ description: "Dienstplan-Datei", accept: { "application/json": [".json"] } }];
const LOCAL_KEY = "dienstplaner-arbeitskopie";

export function hasFileAccess(): boolean {
  return typeof window !== "undefined" && "showSaveFilePicker" in window && "showOpenFilePicker" in window;
}

const picker = () => window as unknown as FilePickerWindow;

export async function pickNewFile(suggestedName: string): Promise<FileSystemFileHandle> {
  return picker().showSaveFilePicker({ suggestedName, types: TYPES });
}

export async function pickExistingFile(): Promise<FileSystemFileHandle> {
  const [handle] = await picker().showOpenFilePicker({ types: TYPES, multiple: false });
  return handle;
}

export async function readHandle(handle: FileSystemFileHandle): Promise<AppData> {
  const file = await handle.getFile();
  return parse(await file.text());
}

export async function writeHandle(handle: FileSystemFileHandle, data: AppData): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(serialize(data));
  await writable.close();
}

export async function ensurePermission(handle: FileSystemFileHandle): Promise<boolean> {
  const h = handle as unknown as PermissionHandle;
  if (typeof h.queryPermission !== "function") return true;
  if ((await h.queryPermission({ mode: "readwrite" })) === "granted") return true;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}

/** True if the user closed the file dialog without choosing. */
export function isCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

// ---- remember the last file (IndexedDB can store file handles) ----

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("dienstplaner", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kv<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const req = op(database.transaction("kv", mode).objectStore("kv"));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export async function rememberHandle(handle: FileSystemFileHandle): Promise<void> {
  try {
    await kv("readwrite", (s) => s.put(handle, "lastFile"));
  } catch {
    // Not fatal: the user just has to pick the file again next time.
  }
}

export async function lastHandle(): Promise<FileSystemFileHandle | null> {
  try {
    return (await kv<FileSystemFileHandle | undefined>("readonly", (s) => s.get("lastFile"))) ?? null;
  } catch {
    return null;
  }
}

export async function forgetHandle(): Promise<void> {
  try {
    await kv("readwrite", (s) => s.delete("lastFile"));
  } catch {
    // ignore
  }
}

// ---- fallback: browser working copy + download/upload ----

export function saveLocal(data: AppData): void {
  localStorage.setItem(LOCAL_KEY, serialize(data));
}

export function loadLocal(): AppData | null {
  const text = localStorage.getItem(LOCAL_KEY);
  return text ? parse(text) : null;
}

export function downloadFile(name: string, data: AppData): void {
  const url = URL.createObjectURL(new Blob([serialize(data)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function readUpload(file: File): Promise<AppData> {
  return parse(await file.text());
}
