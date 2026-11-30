import { scaleLinear } from "d3-scale";

export interface HistoryRow {
  spent: number;
  cap: number | null;
  /** Likely end total for the cycle in progress. */
  forecast: number | null;
}

/**
 * Horizontal bars, one per cycle, on a shared 0…max scale. Returns positions
 * as percentages of the track so the bars stay fluid at any width.
 */
export function historyLayout(rows: HistoryRow[]) {
  const finished = rows.filter((r) => r.forecast == null && r.spent > 0);
  const average = finished.length
    ? finished.reduce((t, r) => t + r.spent, 0) / finished.length
    : null;
  const max = Math.max(
    1,
    average ?? 0,
    ...rows.flatMap((r) => [r.spent, r.cap ?? 0, r.forecast ?? 0]),
  );
  const x = scaleLinear().domain([0, max]).range([0, 100]).nice(4);
  const pct = (v: number | null) => (v == null ? null : x(Math.max(0, v)));

  return {
    /** Average of finished cycles with spending (null if none yet). */
    average,
    averageAt: pct(average),
    rows: rows.map((r) => ({
      spentAt: pct(r.spent)!,
      capAt: pct(r.cap),
      forecastAt: r.forecast != null && r.forecast > r.spent ? pct(r.forecast) : null,
    })),
  };
}
