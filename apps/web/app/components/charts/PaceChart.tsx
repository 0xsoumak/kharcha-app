import {
  addDays,
  formatCompactPaise,
  formatDayMonth,
  formatPaise,
  type CycleSummary,
} from "@kharcha/shared";
import { paceLayout } from "@kharcha/charts";
import type { CSSProperties } from "react";
import { usePrefs } from "../../lib/prefs";
import { Amount } from "../Amount";
import {
  ChartCard,
  ChartTooltip,
  LegendLine,
  TooltipRow,
  tableClass,
  useChartCursor,
  useWidth,
} from "./kit";

const H = 260;
const M = { top: 24, right: 12, bottom: 32, left: 52 };

/**
 * Cumulative spend vs. a steady pace to the cap, with the month-end forecast.
 * One y-axis (rupees), one x-axis (days of the cycle).
 */
export function PaceChart({ s, style }: { s: CycleSummary; style?: CSSProperties }) {
  const { hideAmounts } = usePrefs();
  const [ref, width] = useWidth<HTMLDivElement>();
  const days = s.cycle.days;
  const n = s.daily.length;
  const cap = s.capPaise;
  const current = s.progress.phase === "current";
  const last = s.daily[n - 1]?.runningPaise ?? 0;

  const {
    x,
    y,
    ticks,
    spentPath: spentLine,
    washPath: area,
    steadyAt,
    indexAt,
  } = paceLayout({
    running: s.daily.map((d) => d.runningPaise),
    days,
    cap,
    forecast: current ? s.forecastPaise : null,
    width,
    height: H,
    margin: M,
  });

  const { index, containerProps } = useChartCursor(n, indexAt);
  const hovered = index != null ? s.daily[index] : undefined;

  const subtitle = current
    ? s.aheadOfPacePaise != null && s.aheadOfPacePaise > 0
      ? "Running total — above a steady pace so far."
      : "Running total — at or below a steady pace."
    : "Running total for the cycle.";

  return (
    <ChartCard
      id="pace"
      style={style}
      title="Pace"
      subtitle={subtitle}
      legend={
        <>
          <LegendLine label="Spent" />
          {cap != null && <LegendLine label="Steady pace" muted />}
          {current && <LegendLine label="Forecast" dashed />}
        </>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Spent that day</th>
              <th scope="col">Running total</th>
              {cap != null && <th scope="col">Steady pace</th>}
            </tr>
          </thead>
          <tbody>
            {s.daily.map((d, i) => (
              <tr key={d.date}>
                <th
                  scope="row"
                  className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                >
                  {formatDayMonth(d.date)}
                </th>
                <td>
                  <Amount paise={d.spentPaise} round />
                </td>
                <td>
                  <Amount paise={d.runningPaise} round />
                </td>
                {cap != null && (
                  <td>
                    <Amount paise={steadyAt(i)!} round />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div
        ref={ref}
        {...containerProps}
        role="group"
        aria-label="Pace chart. Use the left and right arrow keys to read each day."
        className="relative rounded-2xl outline-offset-4 select-none"
        style={{ height: H, touchAction: "pan-y" }}
      >
        {width > 0 && (
          <svg width={width} height={H} aria-hidden="true" className="overflow-visible">
            {/* Grid + y ticks */}
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={width - M.right}
                  y1={y(t)}
                  y2={y(t)}
                  strokeWidth={1}
                  style={{ stroke: "var(--k-line)" }}
                />
                {!hideAmounts && (
                  <text
                    x={M.left - 10}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    className="tabular fill-muted font-mono text-[11px]"
                  >
                    {formatCompactPaise(t)}
                  </text>
                )}
              </g>
            ))}

            {/* Cap reference */}
            {cap != null && (
              <g>
                <line
                  x1={M.left}
                  x2={width - M.right}
                  y1={y(cap)}
                  y2={y(cap)}
                  strokeWidth={1.5}
                  style={{ stroke: "var(--k-muted)" }}
                />
                <text
                  x={M.left + 6}
                  y={y(cap) - 8}
                  className="fill-muted font-mono text-[11px] font-semibold tracking-wider"
                >
                  CAP{hideAmounts ? "" : ` ${formatCompactPaise(cap)}`}
                </text>
              </g>
            )}

            {/* Steady pace */}
            {cap != null && (
              <line
                x1={x(0)}
                y1={y(steadyAt(0)!)}
                x2={x(days - 1)}
                y2={y(cap)}
                strokeWidth={2}
                strokeLinecap="round"
                style={{ stroke: "var(--k-muted)", opacity: 0.7 }}
              />
            )}

            {/* Forecast */}
            {current && n > 0 && (
              <line
                x1={x(n - 1)}
                y1={y(last)}
                x2={x(days - 1)}
                y2={y(s.forecastPaise)}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray="4 6"
                style={{ stroke: "var(--k-accent)", opacity: 0.85 }}
              />
            )}

            {/* Spent: wash + bold line */}
            <path d={area} style={{ fill: "var(--k-accent)", opacity: 0.12 }} />
            <path
              d={spentLine}
              fill="none"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ stroke: "var(--k-accent)" }}
            />

            {/* Forecast end marker + label */}
            {current && n > 0 && (
              <g>
                <circle
                  cx={x(days - 1)}
                  cy={y(s.forecastPaise)}
                  r={5}
                  strokeWidth={2.5}
                  style={{ stroke: "var(--k-accent)", fill: "var(--k-surface)" }}
                />
                {!hideAmounts && (
                  <text
                    x={x(days - 1)}
                    y={y(s.forecastPaise) - 14}
                    textAnchor="end"
                    className="fill-ink text-[13px] font-bold"
                  >
                    Likely {formatCompactPaise(s.forecastPaise)}
                  </text>
                )}
              </g>
            )}

            {/* Today marker + value */}
            {n > 0 && (
              <g>
                <circle
                  cx={x(n - 1)}
                  cy={y(last)}
                  r={6}
                  strokeWidth={3}
                  style={{ fill: "var(--k-accent)", stroke: "var(--k-surface)" }}
                />
                {!hideAmounts && index == null && (
                  <text
                    x={x(n - 1)}
                    y={y(last) - 16}
                    textAnchor={x(n - 1) > width - 80 ? "end" : "middle"}
                    className="fill-ink text-[15px] font-extrabold"
                  >
                    {formatCompactPaise(last)}
                  </text>
                )}
              </g>
            )}

            {/* X axis: start, today, end */}
            <g className="fill-muted font-mono text-[11px]">
              <text x={x(0)} y={H - 8} textAnchor="start">
                {formatDayMonth(s.cycle.start)}
              </text>
              {current && n > 2 && n < days - 2 && (
                <text x={x(n - 1)} y={H - 8} textAnchor="middle" className="fill-ink font-semibold">
                  TODAY
                </text>
              )}
              <text x={x(days - 1)} y={H - 8} textAnchor="end">
                {formatDayMonth(s.cycle.end)}
              </text>
            </g>

            {/* Crosshair */}
            {index != null && hovered && (
              <g>
                <line
                  x1={x(index)}
                  x2={x(index)}
                  y1={M.top}
                  y2={H - M.bottom}
                  strokeWidth={1}
                  style={{ stroke: "var(--k-ink)" }}
                />
                <circle
                  cx={x(index)}
                  cy={y(hovered.runningPaise)}
                  r={5}
                  strokeWidth={2}
                  style={{ fill: "var(--k-ink)", stroke: "var(--k-surface)" }}
                />
              </g>
            )}
          </svg>
        )}

        <ChartTooltip x={index != null ? x(index) : null} width={width}>
          {hovered && (
            <div className="flex flex-col gap-2">
              <p className="font-mono text-xs font-bold tracking-wider uppercase">
                {formatDayMonth(hovered.date)} · Day {index! + 1}
              </p>
              <TooltipRow
                value={<Amount paise={hovered.runningPaise} round />}
                label="Spent so far"
              />
              {cap != null && (
                <TooltipRow
                  value={<Amount paise={steadyAt(index!)!} round />}
                  label="Steady pace"
                />
              )}
              {hovered.spentPaise !== 0 && (
                <TooltipRow value={<Amount paise={hovered.spentPaise} round />} label="That day" />
              )}
            </div>
          )}
        </ChartTooltip>
      </div>
      <p className="sr-only" hidden={hideAmounts}>
        {`Spent ${formatPaise(last, { round: true })} by ${formatDayMonth(addDays(s.cycle.start, Math.max(0, n - 1)))}`}
        {current
          ? `, likely ${formatPaise(s.forecastPaise, { round: true })} by ${formatDayMonth(s.cycle.end)}`
          : ""}
        {cap != null ? `, against a cap of ${formatPaise(cap)}.` : "."}
      </p>
    </ChartCard>
  );
}
