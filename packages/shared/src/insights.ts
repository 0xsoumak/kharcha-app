// Overview history charts: spend per cycle (CycleHistory, Investing card)
// and the weekly rhythm (WeekdayChart). Both work on aggregates, so the API
// can feed them SQL GROUP BYs, like `buildSummary`.
import { addDays } from "./dates";
import { type Cycle, type CyclePhase } from "./cycle";
import { buildSummary, effectiveLimits, type DailySpend, type TypeCategoryTotal } from "./summary";
import type { Budget, Category, LocalDate } from "./types";

export interface CycleTotal {
  start: LocalDate;
  end: LocalDate;
  phase: CyclePhase;
  spentPaise: number;
  investedPaise: number;
  capPaise: number | null;
  /** Likely end-of-cycle total — current cycle only. */
  forecastPaise: number | null;
}

/** One aggregate row: a (type, category) sum on one day. */
export interface DatedTotal extends TypeCategoryTotal {
  date: LocalDate;
}

/**
 * Totals for each cycle (oldest first). `rows` cover every cycle's dates;
 * `budgets` is the user's full limit history (effective-dated per cycle).
 */
export function buildCycleHistory(input: {
  cycles: Cycle[];
  today: LocalDate;
  categories: Category[];
  budgets: Budget[];
  rows: DatedTotal[];
}): CycleTotal[] {
  return input.cycles.map((cycle) => {
    const totals = new Map<string, TypeCategoryTotal>();
    for (const r of input.rows) {
      if (r.date < cycle.start || r.date > cycle.end) continue;
      const key = `${r.type}|${r.categoryId ?? ""}`;
      const t = totals.get(key) ?? { type: r.type, categoryId: r.categoryId, paise: 0 };
      t.paise += r.paise;
      totals.set(key, t);
    }
    const s = buildSummary({
      cycle,
      today: input.today,
      categories: input.categories,
      limits: effectiveLimits(input.budgets, cycle.start),
      totals: [...totals.values()],
      daily: [],
    });
    return {
      start: cycle.start,
      end: cycle.end,
      phase: s.progress.phase,
      spentPaise: s.spentPaise,
      investedPaise: s.investedPaise,
      capPaise: s.capPaise,
      forecastPaise: s.progress.phase === "current" ? s.forecastPaise : null,
    };
  });
}

export interface WeekdayRhythm {
  from: LocalDate;
  to: LocalDate;
  /** Monday first. Average day-to-day (flexible) spend on that weekday. */
  days: { label: string; longLabel: string; avgPaise: number; count: number }[];
}

export const WEEKDAYS = [
  ["Mon", "Monday"],
  ["Tue", "Tuesday"],
  ["Wed", "Wednesday"],
  ["Thu", "Thursday"],
  ["Fri", "Friday"],
  ["Sat", "Saturday"],
  ["Sun", "Sunday"],
] as const;

/** 0 = Monday … 6 = Sunday. */
export const mondayIndex = (d: LocalDate) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Average flexible spend per weekday over `from`..`to` (inclusive). Days
 * with no spending count too, so a quiet Tuesday pulls Tuesday's average down.
 */
export function buildWeekdayRhythm(input: {
  from: LocalDate;
  to: LocalDate;
  daily: DailySpend[];
}): WeekdayRhythm {
  const { from, to } = input;
  const sums = new Array<number>(7).fill(0);
  const counts = new Array<number>(7).fill(0);
  for (let d = from; d <= to; d = addDays(d, 1)) counts[mondayIndex(d)]! += 1;
  for (const day of input.daily) {
    if (day.date < from || day.date > to) continue;
    sums[mondayIndex(day.date)]! += day.flexiblePaise;
  }
  return {
    from,
    to,
    days: WEEKDAYS.map(([label, longLabel], i) => ({
      label,
      longLabel,
      count: counts[i]!,
      avgPaise: counts[i] ? Math.round(sums[i]! / counts[i]!) : 0,
    })),
  };
}
