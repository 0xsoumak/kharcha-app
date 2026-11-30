// Pace and forecast formulas. Pure functions on aggregates, so the API can
// feed them SQL sums and the mock/tests can feed them in-memory totals.
import type { Cycle, CycleProgress } from "./cycle";

/**
 * What spending "should" be by today if the cap were spread evenly across the
 * cycle. Null without a cap.
 */
export function steadyPaceToday(capPaise: number | null, progress: CycleProgress): number | null {
  return capPaise == null ? null : Math.round(capPaise * progress.ratio);
}

/**
 * Likely total spend by the end of the cycle.
 *
 *   forecast = fixed spend so far + (flexible spend so far ÷ days elapsed × days in cycle)
 *
 * Fixed costs (rent, EMI) are counted once, not projected forward. Past
 * cycles are complete, so their forecast is simply what was spent; future
 * cycles have no data yet, so it's 0.
 */
export function forecastSpend(input: {
  fixedPaise: number;
  flexiblePaise: number;
  progress: CycleProgress;
  cycle: Pick<Cycle, "days">;
}): number {
  const { fixedPaise, flexiblePaise, progress, cycle } = input;
  if (progress.phase !== "current") return fixedPaise + flexiblePaise;
  return Math.round(fixedPaise + (flexiblePaise / progress.elapsed) * cycle.days);
}

/** Days still to spend in, counting today (0 for past cycles). */
export function daysLeftInCycle(progress: CycleProgress, cycle: Pick<Cycle, "days">): number {
  if (progress.phase === "past") return 0;
  return cycle.days - progress.elapsed + (progress.phase === "current" ? 1 : 0);
}

/**
 * Even share of what's left under the cap for each remaining day, rounded
 * down so following it never tips you over. Null without a cap, once over the
 * cap, or when no days are left.
 */
export function dailyAllowance(
  leftPaise: number | null,
  progress: CycleProgress,
  cycle: Pick<Cycle, "days">,
): number | null {
  const days = daysLeftInCycle(progress, cycle);
  if (leftPaise == null || leftPaise < 0 || days === 0) return null;
  return Math.floor(leftPaise / days);
}
