import type { ISODate, Minutes, MonthKey, Weekday } from "./types";

// All date math is done in UTC so daylight-saving changes never shift a day.

export const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const;
export const WEEKDAY_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"] as const;
export const MONTH_NAMES = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
] as const;

const DAY_MS = 86_400_000;

function toUTC(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isoDate(year: number, month: number, day: number): ISODate {
  return fromUTC(Date.UTC(year, month - 1, day));
}

export function addDays(date: ISODate, n: number): ISODate {
  return fromUTC(toUTC(date) + n * DAY_MS);
}

export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

export function weekdayOf(date: ISODate): Weekday {
  return new Date(toUTC(date)).getUTCDay() as Weekday;
}

export function monthOf(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function addMonths(month: MonthKey, n: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function daysOfMonth(month: MonthKey): ISODate[] {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => isoDate(y, m, i + 1));
}

export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** "13.02." */
export function dayLabel(date: ISODate): string {
  const [, m, d] = date.split("-");
  return `${d}.${m}.`;
}

/** "Fr, 13.02.2026" */
export function longDateLabel(date: ISODate): string {
  const [y, m, d] = date.split("-");
  return `${WEEKDAY_SHORT[weekdayOf(date)]}, ${d}.${m}.${y}`;
}

export function rangesOverlap(aFrom: ISODate, aTo: ISODate, bFrom: ISODate, bTo: ISODate): boolean {
  return aFrom <= bTo && bFrom <= aTo;
}

/**
 * Parses "14", "14:30", "14.30" and the shorthand "20.3" (= 20:30).
 * Returns null for anything that is not a valid time of day.
 */
export function parseTime(text: string): Minutes | null {
  const m = text.trim().match(/^(\d{1,2})(?:[:.](\d{1,2}))?$/);
  if (!m) return null;
  const hours = Number(m[1]);
  let minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (m[2] !== undefined && m[2].length === 1) minutes *= 10;
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
  return hours * 60 + minutes;
}

/** 1230 -> "20:30", 360 -> "06:00". */
export function formatTime(min: Minutes): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Compact form used in the grid: 360 -> "6", 1230 -> "20:30". */
export function formatTimeShort(min: Minutes): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? String(h) : `${h}:${String(m).padStart(2, "0")}`;
}

export function shiftLabel(start: Minutes, end: Minutes): string {
  return `${formatTimeShort(start)}–${formatTimeShort(end)}`;
}

/** 8.5 -> "8,5"; 6.6923 -> "6,69". German decimal comma, at most 2 decimals. */
export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return rounded.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}

/** Like formatHours but always with a sign: "+3,5", "−2", "0". */
export function formatSignedHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  if (rounded === 0) return "0";
  return (rounded > 0 ? "+" : "−") + formatHours(Math.abs(rounded));
}
