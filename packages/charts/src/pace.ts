import { scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import type { Margin } from "./shapes";

export interface PaceInput {
  /** Running total per elapsed day. */
  running: number[];
  /** Days in the cycle. */
  days: number;
  cap: number | null;
  /** Likely end-of-cycle total (current cycle only). */
  forecast: number | null;
  width: number;
  height: number;
  margin: Margin;
}

/** Cumulative-spend chart geometry: one x (day index), one y (paise). */
export function paceLayout({ running, days, cap, forecast, width, height, margin }: PaceInput) {
  const last = running[running.length - 1] ?? 0;
  const x = scaleLinear()
    .domain([0, Math.max(1, days - 1)])
    .range([margin.left, width - margin.right]);
  const y = scaleLinear()
    .domain([0, Math.max(cap ?? 0, forecast ?? 0, last, 1) * 1.04])
    .range([height - margin.bottom, margin.top])
    .nice(4);
  const yv = (v: number) => y(Math.max(0, v));

  const spentPath =
    line<number>()
      .x((_, i) => x(i))
      .y(yv)(running) ?? "";
  const washPath =
    area<number>()
      .x((_, i) => x(i))
      .y0(y(0))
      .y1(yv)(running) ?? "";

  return {
    x,
    y: yv,
    ticks: y.ticks(4),
    spentPath,
    washPath,
    /** Steady-pace value at day index i (null without a cap). */
    steadyAt: (i: number) => (cap != null ? Math.round((cap * (i + 1)) / days) : null),
    /** Nearest day index for a pointer x (container coordinates). */
    indexAt: (px: number) => Math.round(x.invert(px)),
  };
}
