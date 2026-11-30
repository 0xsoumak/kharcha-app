import { DEFAULT_CYCLE_START_DAY } from "./constants";
import { addDays, daysInMonth, diffDays, makeLocalDate, parseLocalDate } from "./dates";
import type { LocalDate } from "./types";

export interface Cycle {
  /** First day, inclusive. Also the cycle's id. */
  start: LocalDate;
  /** Last day, inclusive. */
  end: LocalDate;
  days: number;
}

/** Start date of the cycle beginning in month `m` (1–12). Clamps to the month's last day. */
function startInMonth(y: number, m: number, startDay: number): LocalDate {
  return makeLocalDate(y, m, Math.min(startDay, daysInMonth(y, m)));
}

function nextMonth(y: number, m: number): [number, number] {
  return m === 12 ? [y + 1, 1] : [y, m + 1];
}

function prevMonth(y: number, m: number): [number, number] {
  return m === 1 ? [y - 1, 12] : [y, m - 1];
}

/** Cycle start day is a day of the month, 1–31. Days past a month's end clamp to its last day. */
export function isValidCycleStartDay(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

/** True when `date` is the first day of a cycle (cycles are identified by their start date). */
export function isCycleStart(date: LocalDate, startDay = DEFAULT_CYCLE_START_DAY): boolean {
  return cycleFor(date, startDay).start === date;
}

/** The budget cycle containing `date`. */
export function cycleFor(date: LocalDate, startDay = DEFAULT_CYCLE_START_DAY): Cycle {
  const { y, m } = parseLocalDate(date);
  let [sy, sm] = [y, m];
  let start = startInMonth(sy, sm, startDay);
  if (date < start) {
    [sy, sm] = prevMonth(y, m);
    start = startInMonth(sy, sm, startDay);
  }
  const [ny, nm] = nextMonth(sy, sm);
  const nextStart = startInMonth(ny, nm, startDay);
  return { start, end: addDays(nextStart, -1), days: diffDays(start, nextStart) };
}

/** The cycle `n` cycles after (or before, if negative) `cycle`. */
export function shiftCycle(cycle: Cycle, n: number, startDay = DEFAULT_CYCLE_START_DAY): Cycle {
  let c = cycle;
  for (let i = 0; i < Math.abs(n); i++) {
    c = n > 0 ? cycleFor(addDays(c.end, 1), startDay) : cycleFor(addDays(c.start, -1), startDay);
  }
  return c;
}

export type CyclePhase = "past" | "current" | "future";

export interface CycleProgress {
  phase: CyclePhase;
  /** Days elapsed including today (0 for future cycles, `days` for past ones). */
  elapsed: number;
  /** Elapsed share of the cycle, 0–1. */
  ratio: number;
}

export function cycleProgress(cycle: Cycle, today: LocalDate): CycleProgress {
  if (today < cycle.start) return { phase: "future", elapsed: 0, ratio: 0 };
  if (today > cycle.end) return { phase: "past", elapsed: cycle.days, ratio: 1 };
  const elapsed = diffDays(cycle.start, today) + 1;
  return { phase: "current", elapsed, ratio: elapsed / cycle.days };
}

export function isInCycle(date: LocalDate, cycle: Cycle): boolean {
  return date >= cycle.start && date <= cycle.end;
}
