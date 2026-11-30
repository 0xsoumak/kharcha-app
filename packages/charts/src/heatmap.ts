import { scaleQuantile } from "d3-scale";

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Level 0 = nothing spent; 1–4 = quartiles of the days you did spend, so one
 * big day doesn't wash out the rest.
 */
export function heatLevels(values: number[]): (v: number) => HeatLevel {
  const spent = values.filter((v) => v > 0);
  if (!spent.length) return () => 0;
  const q = scaleQuantile<HeatLevel>().domain(spent).range([1, 2, 3, 4]);
  return (v) => (v <= 0 ? 0 : q(v));
}

/** 0 = Monday … 6 = Sunday, for a YYYY-MM-DD date. */
export const mondayIndex = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
