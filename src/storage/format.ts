// Reading and writing the data file. The file is plain JSON so it stays readable
// and can be repaired or migrated later.

import type { AppData, Employee } from "../domain/types";
import { CURRENT_VERSION, defaultSettings, emptyAppData, newEmployee } from "../domain/defaults";
import { isEncryptedData } from "./vault";

export class FileFormatError extends Error {}

/** Version 1 had a separate "Azubi" type; it is now regular staff in training. */
function migrateEmployee(e: Employee): Employee {
  const kind = (e.kind as string) === "trainee" ? "regular" : e.kind;
  const migrated: Employee = { ...newEmployee(e.id, e.name, kind, e.monthlyHours), ...e, kind };
  if (!Array.isArray(migrated.fixedTimes)) migrated.fixedTimes = [];
  if ((e.kind as string) === "trainee") migrated.inTraining = true;
  return migrated;
}

export function serialize(data: AppData): string {
  return JSON.stringify({ ...data, version: CURRENT_VERSION }, null, 2);
}

/** Parses a data file and fills in anything a newer app version added since it was written. */
export function parse(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileFormatError("Die Datei ist keine gültige Dienstplan-Datei (kein JSON).");
  }
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== "dienstplaner") {
    throw new FileFormatError("Die Datei ist keine Dienstplan-Datei.");
  }
  const input = raw as Partial<AppData>;
  const version = typeof input.version === "number" ? input.version : 0;
  if (version > CURRENT_VERSION) {
    throw new FileFormatError("Die Datei wurde mit einer neueren Version des Dienstplaners erstellt. Bitte das Programm aktualisieren.");
  }

  const base = emptyAppData();
  const data: AppData = {
    ...base,
    ...input,
    format: "dienstplaner",
    version: CURRENT_VERSION,
    settings: { ...defaultSettings(), ...(input.settings ?? {}) },
    templates: Array.isArray(input.templates) ? input.templates : base.templates,
    // Fields added in later versions (e.g. shift preference) get their defaults.
    employees: Array.isArray(input.employees) ? input.employees.map(migrateEmployee) : [],
    wishes: Array.isArray(input.wishes) ? input.wishes : [],
    specialDays: Array.isArray(input.specialDays) ? input.specialDays : [],
    months: input.months && typeof input.months === "object" ? input.months : {},
    costVault: isEncryptedData(input.costVault) ? input.costVault : null,
  };
  for (const [key, plan] of Object.entries(data.months)) {
    data.months[key] = {
      month: key,
      assignments: Array.isArray(plan.assignments) ? plan.assignments : [],
      carryIn: plan.carryIn ?? {},
      closed: plan.closed === true,
      closingBalance: plan.closingBalance ?? {},
    };
  }
  return data;
}
