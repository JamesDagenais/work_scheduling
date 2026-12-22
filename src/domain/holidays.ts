import type { ISODate } from "./types";
import { addDays, isoDate } from "./time";

export interface Holiday {
  id: string;
  name: string;
  date: ISODate;
}

/** Public holidays in Berlin, in calendar order. */
export const BERLIN_HOLIDAYS: { id: string; name: string }[] = [
  { id: "neujahr", name: "Neujahr" },
  { id: "frauentag", name: "Internationaler Frauentag" },
  { id: "karfreitag", name: "Karfreitag" },
  { id: "ostermontag", name: "Ostermontag" },
  { id: "tag-der-arbeit", name: "Tag der Arbeit" },
  { id: "himmelfahrt", name: "Christi Himmelfahrt" },
  { id: "pfingstmontag", name: "Pfingstmontag" },
  { id: "einheit", name: "Tag der Deutschen Einheit" },
  { id: "weihnachten-1", name: "1. Weihnachtstag" },
  { id: "weihnachten-2", name: "2. Weihnachtstag" },
];

/** Easter Sunday (Gregorian calendar, anonymous algorithm). */
export function easterSunday(year: number): ISODate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDate(year, month, day);
}

export function berlinHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const dates: Record<string, ISODate> = {
    "neujahr": isoDate(year, 1, 1),
    "frauentag": isoDate(year, 3, 8),
    "karfreitag": addDays(easter, -2),
    "ostermontag": addDays(easter, 1),
    "tag-der-arbeit": isoDate(year, 5, 1),
    "himmelfahrt": addDays(easter, 39),
    "pfingstmontag": addDays(easter, 50),
    "einheit": isoDate(year, 10, 3),
    "weihnachten-1": isoDate(year, 12, 25),
    "weihnachten-2": isoDate(year, 12, 26),
  };
  return BERLIN_HOLIDAYS.map((h) => ({ ...h, date: dates[h.id] })).sort((a, b) => a.date.localeCompare(b.date));
}

const cache = new Map<number, Map<ISODate, Holiday>>();

export function holidayOn(date: ISODate): Holiday | undefined {
  const year = Number(date.slice(0, 4));
  let byDate = cache.get(year);
  if (!byDate) {
    byDate = new Map(berlinHolidays(year).map((h) => [h.date, h]));
    cache.set(year, byDate);
  }
  return byDate.get(date);
}
