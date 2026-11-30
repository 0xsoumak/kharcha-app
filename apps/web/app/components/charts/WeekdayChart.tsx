import { weekdayLayout } from "@kharcha/charts";
import { formatCompactPaise, formatDayMonth, formatPaise } from "@kharcha/shared";
import type { CSSProperties } from "react";
import type { WeekdayRhythm } from "@kharcha/shared";
import { usePrefs } from "../../lib/prefs";
import { Amount } from "../Amount";
import { ChartCard, ChartTooltip, TooltipRow, tableClass, useChartCursor, useWidth } from "./kit";

const H = 200;
const M = { top: 28, right: 4, bottom: 30, left: 4 };

/** Average everyday spend by weekday over the last three cycles. The priciest day is the only one in accent. */
export function WeekdayChart({ data, style }: { data: WeekdayRhythm; style?: CSSProperties }) {
  const { hideAmounts } = usePrefs();
  const [ref, width] = useWidth<HTMLDivElement>();
  const days = data.days;
  const values = days.map((d) => d.avgPaise);
  const top = values.reduce((b, v, i) => (v > values[b]! ? i : b), 0);
  const low = values.reduce((b, v, i) => (v < values[b]! ? i : b), 0);

  const { base, y, center: cx, bars, indexAt } = weekdayLayout(values, width, H, M);
  const { index, containerProps } = useChartCursor(7, indexAt, top);
  const hovered = index != null ? days[index] : undefined;
  const topDay = days[top]!;
  const lowDay = days[low]!;

  return (
    <ChartCard
      id="weekday"
      style={style}
      title="Weekly rhythm"
      subtitle={
        values[top]! > 0 ? (
          <>
            <span className="font-semibold text-ink">{topDay.longLabel}s</span> cost the most
            {!hideAmounts && (
              <> — {formatPaise(topDay.avgPaise, { round: true })} on average</>
            )}. {lowDay.longLabel}s are the lightest.
          </>
        ) : (
          "Not enough history yet."
        )
      }
      table={
        <table className={tableClass}>
          <caption className="sr-only">
            Average everyday spend per weekday, {formatDayMonth(data.from)} to{" "}
            {formatDayMonth(data.to)}
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Average</th>
              <th scope="col">Days counted</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.label}>
                <th
                  scope="row"
                  className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                >
                  {d.longLabel}
                </th>
                <td>
                  <Amount paise={d.avgPaise} round />
                </td>
                <td>{d.count}</td>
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
        aria-label="Weekly rhythm chart. Use the left and right arrow keys to read each weekday."
        className="relative rounded-2xl outline-offset-4 select-none"
        style={{ height: H, touchAction: "pan-y" }}
      >
        {width > 0 && (
          <svg width={width} height={H} aria-hidden="true" className="overflow-visible">
            <line
              x1={M.left}
              x2={width - M.right}
              y1={base}
              y2={base}
              strokeWidth={1}
              style={{ stroke: "var(--k-line)" }}
            />
            {values.map((v, i) => {
              const isTop = i === top;
              const active = index === i;
              return (
                <g key={i}>
                  <path
                    d={bars[i]}
                    style={{
                      fill: active ? "var(--k-ink)" : isTop ? "var(--k-accent)" : "var(--k-edge)",
                    }}
                  />
                  <text
                    x={cx(i)}
                    y={H - 8}
                    textAnchor="middle"
                    className={`font-mono text-[11px] font-semibold tracking-wider uppercase ${
                      isTop || active ? "fill-ink" : "fill-muted"
                    }`}
                  >
                    {days[i]!.label.slice(0, 2)}
                  </text>
                </g>
              );
            })}
            {!hideAmounts && index == null && values[top]! > 0 && (
              <text
                x={cx(top)}
                y={y(values[top]!) - 10}
                textAnchor="middle"
                className="fill-ink text-[13px] font-bold"
              >
                {formatCompactPaise(values[top]!)}
              </text>
            )}
          </svg>
        )}
        <ChartTooltip x={index != null ? cx(index) : null} width={width}>
          {hovered && (
            <div className="flex flex-col gap-1">
              <p className="font-mono text-xs font-bold tracking-wider uppercase">
                {hovered.longLabel}
              </p>
              <TooltipRow value={<Amount paise={hovered.avgPaise} round />} label="Average day" />
            </div>
          )}
        </ChartTooltip>
      </div>
    </ChartCard>
  );
}
