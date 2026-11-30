import { historyLayout } from "@kharcha/charts";
import { formatDayMonth } from "@kharcha/shared";
import type { CSSProperties } from "react";
import type { CycleTotal } from "@kharcha/shared";
import { Amount } from "../Amount";
import { Icon } from "../Icon";
import { LIMIT_MARK } from "../Meter";
import { ChartCard, tableClass, useChartCursor } from "./kit";

/**
 * Spend per budget cycle, newest first, as horizontal bars on one shared scale.
 * Current cycle = accent (dashed extension = likely end total); past = grey.
 * Per-row tick = that cycle's cap; dashed column = average of finished cycles.
 */
export function CycleHistory({ data, style }: { data: CycleTotal[]; style?: CSSProperties }) {
  const rows = [...data].reverse(); // newest first
  const layout = historyLayout(
    rows.map((r) => ({ spent: r.spentPaise, cap: r.capPaise, forecast: r.forecastPaise })),
  );
  const { index, setIndex, containerProps } = useChartCursor(rows.length, null, 0, 1);
  const active = index != null ? rows[index] : undefined;
  const avg = layout.average;
  const now = rows.find((r) => r.phase === "current");
  const nowTotal = now ? (now.forecastPaise ?? now.spentPaise) : null;
  const diff = avg && nowTotal != null ? Math.round(((nowTotal - avg) / avg) * 100) : null;
  const hasCap = rows.some((r) => r.capPaise != null);

  return (
    <ChartCard
      id="history"
      style={style}
      title="Last 6 cycles"
      subtitle={
        diff == null ? (
          "Total spend per budget cycle."
        ) : Math.abs(diff) < 5 ? (
          <>This cycle is heading for about your average.</>
        ) : (
          <>
            This cycle is heading for{" "}
            <span className={`font-semibold ${diff > 0 ? "text-near" : "text-accent"}`}>
              {Math.abs(diff)}% {diff > 0 ? "more" : "less"}
            </span>{" "}
            than your average.
          </>
        )
      }
      legend={
        <>
          {avg != null && (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-4 border-l-2 border-dashed border-muted" />
              Average
            </li>
          )}
          {hasCap && (
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className={`h-4 ${LIMIT_MARK}`} />
              Cap
            </li>
          )}
        </>
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">Cycle</th>
              <th scope="col">Spent</th>
              <th scope="col">Cap</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.start}>
                <th
                  scope="row"
                  className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                >
                  {formatDayMonth(r.start)} – {formatDayMonth(r.end)}
                  {r.phase === "current" && " (this cycle)"}
                </th>
                <td>
                  <Amount paise={r.spentPaise} round />
                  {r.forecastPaise != null && (
                    <>
                      {" "}
                      (likely <Amount paise={r.forecastPaise} round />)
                    </>
                  )}
                </td>
                <td>{r.capPaise != null ? <Amount paise={r.capPaise} round /> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div
        {...containerProps}
        role="group"
        aria-label="Spend per cycle, newest first. Use the arrow keys to read each cycle."
        aria-describedby="history-readout"
        className="flex flex-col gap-3 rounded-2xl outline-offset-4"
      >
        {rows.map((r, i) => {
          const L = layout.rows[i]!;
          const current = r.phase === "current";
          const over = r.capPaise != null && r.spentPaise > r.capPaise;
          const isActive = index === i;
          return (
            <div
              key={r.start}
              aria-hidden="true"
              onPointerEnter={() => setIndex(i)}
              className="grid grid-cols-[3.75rem_1fr_auto] items-center gap-3"
            >
              <span
                className={`font-mono text-xs font-semibold uppercase ${current || isActive ? "text-ink" : "text-muted"}`}
              >
                {current ? "Now" : formatDayMonth(r.start)}
              </span>

              <div className="relative h-7">
                {/* Average of finished cycles */}
                {layout.averageAt != null && (
                  <span
                    className="absolute -top-1.5 -bottom-1.5 border-l-2 border-dashed border-muted/70"
                    style={{ left: `${layout.averageAt}%` }}
                  />
                )}
                {/* Likely end total (current cycle) */}
                {L.forecastAt != null && (
                  <span
                    className="absolute inset-y-0 rounded-r-md border-2 border-l-0 border-dashed border-accent"
                    style={{ left: `${L.spentAt}%`, width: `${L.forecastAt - L.spentAt}%` }}
                  />
                )}
                <span
                  className={`absolute inset-y-0 left-0 rounded-l-sm rounded-r-md ${
                    isActive ? "bg-ink" : current ? "bg-accent" : "bg-edge"
                  }`}
                  style={{ width: `${Math.max(L.spentAt, 0.6)}%` }}
                />
                {/* This cycle's cap */}
                {L.capAt != null && (
                  <span
                    className={`absolute -top-1 -bottom-1 -translate-x-1/2 ${LIMIT_MARK}`}
                    style={{ left: `${L.capAt}%` }}
                  />
                )}
              </div>

              <span
                className={`flex min-w-[4.75rem] items-center justify-end gap-1 text-sm font-bold ${
                  over ? "text-over" : current || isActive ? "text-ink" : "text-muted"
                }`}
              >
                {over && <Icon name="over" size={14} strokeWidth={2.6} />}
                <Amount paise={r.spentPaise} round />
              </span>
            </div>
          );
        })}
      </div>

      <p
        id="history-readout"
        aria-live="polite"
        className="mt-4 flex min-h-12 flex-wrap items-baseline gap-x-3 rounded-2xl bg-raised px-4 py-3"
      >
        {active ? (
          <>
            <span className="font-semibold">
              {formatDayMonth(active.start)} – {formatDayMonth(active.end)}
            </span>
            <span className="text-lg font-extrabold">
              <Amount paise={active.spentPaise} round />
            </span>
            <span className="text-muted">
              {active.forecastPaise != null ? (
                <>
                  so far · likely <Amount paise={active.forecastPaise} round />
                </>
              ) : active.capPaise != null ? (
                active.spentPaise > active.capPaise ? (
                  <>
                    <Amount paise={active.spentPaise - active.capPaise} round /> over cap
                  </>
                ) : (
                  <>
                    <Amount paise={active.capPaise - active.spentPaise} round /> under cap
                  </>
                )
              ) : (
                "no cap"
              )}
            </span>
          </>
        ) : (
          <span className="text-muted">
            {avg != null ? (
              <>
                Average cycle:{" "}
                <Amount paise={Math.round(avg)} round className="font-semibold text-ink" />. Tap,
                hover or tab to a cycle.
              </>
            ) : (
              "Tap, hover or tab to a cycle for details."
            )}
          </span>
        )}
      </p>
    </ChartCard>
  );
}
