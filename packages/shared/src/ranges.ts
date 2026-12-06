// Activity's "When" filter: quick ranges and custom spans, shared by web and Android.
import { DEFAULT_CYCLE_START_DAY } from "./constants";
import { cycleFor, shiftCycle } from "./cycle";
import { addDays, daysInMonth, formatDayMonth, makeLocalDate, parseLocalDate } from "./dates";
import type { LocalDate } from "./types";

export const RANGE_PRESETS = [
  { key: "cycle", label: "This cycle" },
  { key: "last-cycle", label: "Last cycle" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "3m", label: "Last 3 months" },
  { key: "6m", label: "Last 6 months" },
  { key: "ytd", label: "This year" },
  { key: "12m", label: "Last 12 months" },
  { key: "all", label: "All time" },
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number]["key"];
export type RangeValue =
  { preset: RangePreset } | { preset: "custom"; from: LocalDate; to: LocalDate };

export const isRangePreset = (v: string | null | undefined): v is RangePreset =>
  RANGE_PRESETS.some((p) => p.key === v);

/** `n` months before `date`, clamped to the month's last day (31 May − 3 months = 28 Feb). */
function monthsBefore(date: LocalDate, n: number): LocalDate {
  const { y, m, d } = parseLocalDate(date);
  const total = y * 12 + (m - 1) - n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return makeLocalDate(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** The days a preset covers, both ends inclusive. `undefined` for "All time". */
export function presetDates(
  preset: RangePreset,
  today: LocalDate,
  startDay = DEFAULT_CYCLE_START_DAY,
): { from: LocalDate; to: LocalDate } | undefined {
  const monthsBack = (n: number) => addDays(monthsBefore(today, n), 1);
  const current = cycleFor(today, startDay);
  switch (preset) {
    case "cycle":
      return { from: current.start, to: today };
    case "last-cycle": {
      const c = shiftCycle(current, -1, startDay);
      return { from: c.start, to: c.end };
    }
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "3m":
      return { from: monthsBack(3), to: today };
    case "6m":
      return { from: monthsBack(6), to: today };
    case "ytd":
      return { from: `${today.slice(0, 4)}-01-01` as LocalDate, to: today };
    case "12m":
      return { from: monthsBack(12), to: today };
    case "all":
      return undefined;
  }
}

/**
 * The transaction-list query for a range: whole cycles go by cycle start,
 * every other range is an explicit from/to.
 */
export function rangeQuery(
  range: RangeValue,
  today: LocalDate,
  startDay = DEFAULT_CYCLE_START_DAY,
): { cycle: LocalDate | "all" | "custom"; from?: LocalDate; to?: LocalDate } {
  const current = cycleFor(today, startDay);
  switch (range.preset) {
    case "all":
      return { cycle: "all" };
    case "cycle":
      return { cycle: current.start };
    case "last-cycle":
      return { cycle: shiftCycle(current, -1, startDay).start };
    case "custom":
      return { cycle: "custom", from: range.from, to: range.to };
    default:
      return { cycle: "custom", ...presetDates(range.preset, today, startDay) };
  }
}

/** "1 Sept – 30 Nov", with years only when they aren't this year's. */
export function formatRange(from: LocalDate, to: LocalDate, today: LocalDate): string {
  const fmt = (d: LocalDate) =>
    d.slice(0, 4) === today.slice(0, 4)
      ? formatDayMonth(d)
      : `${formatDayMonth(d)} ${d.slice(0, 4)}`;
  return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}

export function rangeLabel(value: RangeValue, today: LocalDate): string {
  return value.preset === "custom"
    ? formatRange(value.from, value.to, today)
    : RANGE_PRESETS.find((p) => p.key === value.preset)!.label;
}

/** Activity's "Amount" filter steps, in rupees. Kharcha is for the bigger spends, so these start at ₹1,000. */
export const MIN_AMOUNT_STEPS = [1_000, 5_000, 10_000, 25_000, 50_000] as const;
