import { scaleBand, scaleLinear } from "d3-scale";
import { columnPath, type Margin } from "./shapes";

/** Seven columns (Mon–Sun) on one linear y scale. */
export function weekdayLayout(values: number[], width: number, height: number, margin: Margin) {
  const x = scaleBand<number>()
    .domain(values.map((_, i) => i))
    .range([margin.left, width - margin.right]);
  const y = scaleLinear()
    .domain([0, Math.max(1, ...values)])
    .range([height - margin.bottom, margin.top])
    .nice(3);
  const barW = Math.min(32, x.bandwidth() * 0.56);
  const center = (i: number) => x(i)! + x.bandwidth() / 2;
  const base = y(0);

  return {
    base,
    y,
    center,
    bars: values.map((v, i) => columnPath(center(i) - barW / 2, y(v), barW, base - y(v), 6)),
    /** Column under a pointer x (container coordinates). */
    indexAt: (px: number) => Math.floor((px - margin.left) / Math.max(1, x.step())),
  };
}
