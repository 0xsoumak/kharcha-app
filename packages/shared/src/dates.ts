import { DEFAULT_TIMEZONE } from "./constants";
import type { LocalDate } from "./types";

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

const localDateFormatters = new Map<string, Intl.DateTimeFormat>();

/** Calendar date of `instant` in `timeZone`, as `YYYY-MM-DD`. */
export function toLocalDate(instant: Date, timeZone = DEFAULT_TIMEZONE): LocalDate {
  let f = localDateFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    localDateFormatters.set(timeZone, f);
  }
  // Read the parts rather than trusting a locale's layout: Hermes on Android
  // formats with the phone's ICU data, which differs between Android versions.
  const parts = f.formatToParts(instant);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return makeLocalDate(part("year"), part("month"), part("day"));
}

export function todayLocal(timeZone = DEFAULT_TIMEZONE): LocalDate {
  return toLocalDate(new Date(), timeZone);
}

export function parseLocalDate(date: LocalDate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

export function makeLocalDate(y: number, m: number, d: number): LocalDate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** True for a real calendar date written exactly as `YYYY-MM-DD` (rejects 2026-02-30). */
export function isValidLocalDate(value: string): value is LocalDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parseLocalDate(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** A moment in time as a UTC ISO string (`2026-11-30T08:15:00.000Z`), for timestamps. */
export function toUtcTimestamp(instant: Date = new Date()): string {
  return instant.toISOString();
}

function toUtcMs(date: LocalDate): number {
  const { y, m, d } = parseLocalDate(date);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): LocalDate {
  const dt = new Date(ms);
  return makeLocalDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: LocalDate, n: number): LocalDate {
  return fromUtcMs(toUtcMs(date) + n * DAY_MS);
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);
}

/** `m` is 1–12. */
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const dayMonthFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const weekdayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** "7 Nov" */
export function formatDayMonth(date: LocalDate): string {
  return dayMonthFmt.format(toUtcMs(date));
}

/** "Mon" */
export function formatWeekday(date: LocalDate): string {
  return weekdayFmt.format(toUtcMs(date));
}

/** "Monday, 7 November" — for screen readers and headings. */
export function formatLongDate(date: LocalDate): string {
  return longFmt.format(toUtcMs(date));
}

/** "Today", "Yesterday", or "Mon, 7 Nov". */
export function formatRelativeDay(date: LocalDate, today: LocalDate): string {
  const d = diffDays(date, today);
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  return `${formatWeekday(date)}, ${formatDayMonth(date)}`;
}
