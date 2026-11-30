import { donutLayout, spendSlices } from "@kharcha/charts";
import { formatCompactPaise, formatPaise, type CycleSummary } from "@kharcha/shared";
import type { CSSProperties } from "react";
import { usePrefs } from "../../lib/prefs";
import { Amount } from "../Amount";
import { ChartCard, tableClass, useChartCursor } from "./kit";

/**
 * Validated dark-mode categorical steps (adjacent-pair CVD-safe in this order on
 * both surfaces) + a neutral for "Everything else". Arcs are drawn in rank order,
 * so neighbours on the ring are always neighbours in this list.
 */
const SLOTS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
const REST = "#8f8f8f";

const SIZE = 272;
const RING = { radius: 110, thickness: 28, gap: 4, cornerRadius: 5, grow: 4 };

const pct = (share: number) => `${Math.round(share * 100)}%`;

/** Where the cycle's spending went, by category. */
export function CategoryDonut({ s, style }: { s: CycleSummary; style?: CSSProperties }) {
  const { hideAmounts } = usePrefs();
  const { slices, total } = spendSlices(s, SLOTS.length);
  const list = slices.map((sl) => ({ ...sl, color: sl.slot != null ? SLOTS[sl.slot]! : REST }));
  const { index, setIndex, containerProps } = useChartCursor(list.length, null, 0);
  const active = index != null ? list[index] : undefined;
  const c = SIZE / 2;
  const arcs = donutLayout(
    list.map((sl) => sl.paise),
    RING,
  );
  return (
    <ChartCard
      id="donut"
      style={style}
      title="Where it went"
      subtitle={
        list[0] ? (
          <>
            <span className="font-semibold text-ink">{list[0].name}</span> is the biggest share at{" "}
            {pct(list[0].share)}.
          </>
        ) : (
          "No spending this cycle yet."
        )
      }
      table={
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Spent</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {s.categories
              .filter((r) => r.spentPaise > 0)
              .sort((a, b) => b.spentPaise - a.spentPaise)
              .map((r) => (
                <tr key={r.category.id}>
                  <th
                    scope="row"
                    className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                  >
                    {r.category.name}
                  </th>
                  <td>
                    <Amount paise={r.spentPaise} round />
                  </td>
                  <td>{pct(r.spentPaise / total)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      }
    >
      {list.length === 0 ? (
        <p className="text-muted">Add an expense to see the breakdown.</p>
      ) : (
        <div className="flex flex-col items-center gap-6">
          <div
            {...containerProps}
            role="group"
            aria-label="Spending by category. Use the left and right arrow keys to read each category."
            aria-describedby="donut-readout"
            className="relative rounded-full outline-offset-4"
            style={{ width: SIZE, height: SIZE }}
          >
            <svg width={SIZE} height={SIZE} aria-hidden="true">
              <g transform={`translate(${c} ${c})`}>
                {arcs.map((a, i) => (
                  <path
                    key={list[i]!.key}
                    d={index === i ? a.focusedPath : a.path}
                    onPointerEnter={() => setIndex(i)}
                    style={{
                      fill: list[i]!.color,
                      opacity: index != null && index !== i ? 0.35 : 1,
                      transition: "opacity 150ms",
                    }}
                  />
                ))}
              </g>
            </svg>
            {/* Centre readout: total, or the focused category. */}
            <div
              id="donut-readout"
              aria-live="polite"
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center"
            >
              {active ? (
                <>
                  <span className="max-w-full truncate text-sm font-semibold">
                    <span aria-hidden="true">{active.emoji} </span>
                    {active.name}
                  </span>
                  <span className="text-3xl font-extrabold tracking-tight">
                    {hideAmounts ? (
                      <Amount paise={active.paise} />
                    ) : (
                      formatCompactPaise(active.paise)
                    )}
                  </span>
                  <span className="font-mono text-sm text-muted">{pct(active.share)}</span>
                  <span className="sr-only">
                    {hideAmounts ? "" : formatPaise(active.paise, { round: true })}
                  </span>
                </>
              ) : (
                <>
                  <span className="label">Spent</span>
                  <span className="text-4xl font-extrabold tracking-tight">
                    {hideAmounts ? <Amount paise={total} /> : formatCompactPaise(total)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Inline legend: colour + emoji + name + amount + share. Wraps; never truncates. */}
          <ul
            className="flex w-full flex-wrap gap-x-6 gap-y-2"
            onPointerLeave={(e) => e.pointerType !== "touch" && setIndex(null)}
          >
            {list.map((sl, i) => (
              <li
                key={sl.key}
                onPointerEnter={() => setIndex(i)}
                className={`flex min-h-8 items-center gap-2 text-sm whitespace-nowrap transition-opacity ${
                  index != null && index !== i ? "opacity-50" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-[3px]"
                  style={{ background: sl.color }}
                />
                <span className="text-muted">
                  <span aria-hidden="true">{sl.emoji} </span>
                  {sl.name}
                </span>
                <Amount paise={sl.paise} round className="font-bold" />
                <span className="tabular font-mono text-muted">{pct(sl.share)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
