import { heatLevels, mondayIndex } from "@kharcha/charts";
import {
  addDays,
  formatDayMonth,
  formatLongDate,
  parseLocalDate,
  type CycleSummary,
} from "@kharcha/shared";
import type { CSSProperties } from "react";
import { Amount } from "../Amount";
import { ChartCard, tableClass, useChartCursor } from "./kit";

/**
 * Calendar heatmap of everyday (flexible) spend across the cycle. One accent
 * hue, dim → bright; grey = no-spend day. Levels are quartiles of your own
 * spend days so one big day doesn't wash out the rest.
 */

const LEVEL_FILL = [
  "var(--k-raised)",
  "color-mix(in oklab, var(--k-accent) 24%, var(--k-surface))",
  "color-mix(in oklab, var(--k-accent) 42%, var(--k-surface))",
  "color-mix(in oklab, var(--k-accent) 80%, var(--k-surface))",
  "var(--k-accent)",
];
/**
 * Day-number ink per level. Checked for every accent on both surfaces:
 * L1–L2 light ink ≥ 5.1:1, L3–L4 dark ink ≥ 5.0:1 (a 50%-ish middle step fails both, so it's skipped).
 */
const LEVEL_TEXT = ["text-muted", "text-ink", "text-ink", "text-on-accent", "text-on-accent"];
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export function DailyChart({ s, style }: { s: CycleSummary; style?: CSSProperties }) {
  const days = s.cycle.days;
  const n = s.daily.length; // elapsed days, including today
  const values = s.daily.map((d) => Math.max(0, d.flexiblePaise));
  const level = heatLevels(values);
  const spendDays = values.filter((v) => v > 0).length;
  const offset = mondayIndex(s.cycle.start);
  const current = s.progress.phase === "current";

  const { index, setIndex, containerProps } = useChartCursor(n, null, n - 1, 7);
  const hovered = index != null ? s.daily[index] : undefined;

  return (
    <ChartCard
      id="daily"
      style={style}
      title="Day by day"
      subtitle={
        <>
          <span className="font-semibold text-ink">
            Spent on {spendDays} of {n} {n === 1 ? "day" : "days"}
          </span>{" "}
          · everyday spending, without fixed costs.
        </>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Everyday spend</th>
            </tr>
          </thead>
          <tbody>
            {s.daily.map((d) => (
              <tr key={d.date}>
                <th
                  scope="row"
                  className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                >
                  {formatDayMonth(d.date)}
                </th>
                <td>
                  {d.flexiblePaise > 0 ? <Amount paise={d.flexiblePaise} round /> : "No spend"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="mx-auto w-full max-w-[26rem]">
        <div aria-hidden="true" className="grid grid-cols-7 gap-2 pb-2">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className="text-center font-mono text-xs font-semibold text-muted">
              {w}
            </span>
          ))}
        </div>

        <div
          {...containerProps}
          role="group"
          aria-label="Daily spending calendar. Use arrow keys to move between days; up and down move by a week."
          aria-describedby="daily-readout"
          className="grid grid-cols-7 gap-2 rounded-2xl outline-offset-4"
        >
          {Array.from({ length: offset }, (_, i) => (
            <span key={`pad${i}`} aria-hidden="true" />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const date = addDays(s.cycle.start, i);
            const { d } = parseLocalDate(date);
            const past = i < n;
            const isToday = current && i === n - 1;
            const lvl = past ? level(values[i]!) : 0;
            const active = index === i;
            return (
              <span
                key={date}
                aria-hidden="true"
                onPointerEnter={past ? () => setIndex(i) : undefined}
                className={`tabular grid aspect-square place-items-center rounded-xl font-mono text-[0.8rem] font-bold ${
                  past ? LEVEL_TEXT[lvl] : "border-2 border-dashed border-line text-muted/70"
                } ${isToday ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""} ${
                  active ? "outline-3 outline-offset-2 outline-ink" : ""
                }`}
                style={past ? { background: LEVEL_FILL[lvl] } : undefined}
              >
                {d === 1 ? formatDayMonth(date).replace(" ", " ") : d}
              </span>
            );
          })}
        </div>

        {/* Readout: what hover/keyboard is on. Announced politely. */}
        <p
          id="daily-readout"
          aria-live="polite"
          className="mt-4 flex min-h-12 flex-wrap items-baseline gap-x-3 rounded-2xl bg-raised px-4 py-3"
        >
          {hovered ? (
            <>
              <span className="font-semibold">
                {WEEKDAY_NAMES[mondayIndex(hovered.date)]}, {formatDayMonth(hovered.date)}
              </span>
              <span className="text-lg font-extrabold">
                {hovered.flexiblePaise > 0 ? (
                  <Amount paise={hovered.flexiblePaise} round />
                ) : (
                  "No spend 🎉"
                )}
              </span>
              <span className="sr-only">{formatLongDate(hovered.date)}</span>
            </>
          ) : (
            <span className="text-muted">Hover or tab to a day for details.</span>
          )}
        </p>

        <div className="mt-4 flex items-center gap-2 text-sm text-muted" aria-hidden="true">
          Less
          {LEVEL_FILL.map((fill, i) => (
            <span key={i} className="size-4 rounded-[0.3rem]" style={{ background: fill }} />
          ))}
          More
          <span className="ml-auto flex items-center gap-2">
            <span className="size-4 rounded-[0.3rem] ring-2 ring-ink ring-offset-1 ring-offset-surface" />
            Today
          </span>
        </div>
      </div>
    </ChartCard>
  );
}
