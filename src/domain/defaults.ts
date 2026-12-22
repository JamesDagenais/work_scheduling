import type { AppData, Employee, EmployeeKind, Settings, ShiftTemplate } from "./types";

export const CURRENT_VERSION = 3;

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

export function defaultSettings(): Settings {
  return {
    // index 0 = Sunday
    openingHours: [
      { open: h(8), close: h(20) },
      { open: h(7), close: h(20) },
      { open: h(7), close: h(20) },
      { open: h(7), close: h(20) },
      { open: h(7), close: h(20) },
      { open: h(7), close: h(20) },
      { open: h(7), close: h(20) },
    ],
    holidayHours: {},
    openerLeadMinutes: 60,
    closerTrailMinutes: 30,
    minHandoverMinutes: 60,
    maxAloneMinutes: h(6),
    maxRegularStaffPerDay: 3,
    // Fri–Mon are the busy days
    targetStaffPerWeekday: [3, 3, 2, 2, 2, 3, 3],
    hoursToleranceHours: 10,
    absenceDivisor: 26,
    absenceCreditWeekdays: [1, 2, 3, 4, 5, 6],
    sundayHolidayFactor: 1.5,
    breakRules: [
      { overMinutes: h(8), breakMinutes: 30 },
      { overMinutes: h(9), breakMinutes: 45 },
    ],
    maxDailyWorkMinutes: h(10),
    minRestMinutes: h(11),
    maxConsecutiveDays: 6,
  };
}

/** Shift presets; all of them can be changed in the settings. */
export function defaultTemplates(): ShiftTemplate[] {
  const t = (
    id: string, name: string, start: number, end: number,
    opts: Partial<Pick<ShiftTemplate, "startAtOpening" | "endAtClosing" | "forStudents">> = {},
  ): ShiftTemplate => ({
    id, name, start, end,
    startAtOpening: opts.startAtOpening ?? false,
    endAtClosing: opts.endAtClosing ?? false,
    forStudents: opts.forStudents ?? false,
  });
  return [
    t("frueh", "Früh", h(6), h(15), { startAtOpening: true }),
    t("frueh-kurz", "Früh kurz", h(6), h(13), { startAtOpening: true }),
    t("mittel", "Mittel", h(10), h(18)),
    t("mittel-kurz", "Mittel kurz", h(10), h(16)),
    t("spaet-lang", "Spät lang", h(12), h(20, 30), { endAtClosing: true }),
    t("spaet", "Spät", h(14), h(20, 30), { endAtClosing: true }),
    t("spaet-kurz", "Spät kurz", h(15), h(20, 30), { endAtClosing: true }),
    t("aushilfe-mittag", "Aushilfe Mittag", h(12), h(15), { forStudents: true }),
    t("aushilfe-nachmittag", "Aushilfe Nachmittag", h(16), h(18), { forStudents: true }),
  ];
}

export function newEmployee(id: string, name: string, kind: EmployeeKind = "regular", monthlyHours = 100): Employee {
  return {
    id,
    name,
    short: initials(name),
    kind,
    monthlyHours,
    canOpen: kind === "regular",
    canClose: kind === "regular",
    inTraining: false,
    preference: "none",
    allowedTemplateIds: [],
    fixedTimes: [],
    openingBalance: 0,
    vacationDays: 0,
    active: true,
  };
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function emptyAppData(): AppData {
  return {
    format: "dienstplaner",
    version: CURRENT_VERSION,
    shopName: "",
    settings: defaultSettings(),
    templates: defaultTemplates(),
    employees: [],
    wishes: [],
    specialDays: [],
    months: {},
    costVault: null,
  };
}

let counter = 0;
/** Short unique id; good enough for a single-user local file. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
