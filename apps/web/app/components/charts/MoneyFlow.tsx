import { flowLayout, type FlowKind, type FlowLink, type FlowNode } from "@kharcha/charts";
import type { CycleSummary } from "@kharcha/shared";
import type { CSSProperties } from "react";
import { Amount } from "../Amount";
import { Icon } from "../Icon";
import { ChartCard, tableClass, useChartCursor, useWidth } from "./kit";

/**
 * Income → Fixed / Everyday / Kept → categories (d3-sankey layout).
 * Colour follows the bucket, never rank, and a category inherits its bucket's
 * hue. The accent is reserved for what you kept. Every node is direct-labelled,
 * so identity never rests on colour alone.
 *
 * Bucket hues were run through the dataviz validator on both dark surfaces
 * (#1c1c1c, #0e0e0e) next to every accent option: CVD ΔE ≥ 9.6 and
 * normal-vision ΔE ≥ 15 between neighbours, and ≥ 3:1 contrast.
 */

const COLOR: Record<FlowKind, string> = {
  income: "var(--k-ink)",
  savings: "var(--k-over)",
  fixed: "#6f8bf2", // blue: rent, bills, the locked-in stuff
  everyday: "#dc8236", // orange: discretionary
  invested: "#1ea38c", // teal
  kept: "var(--k-accent)",
  leaf: "var(--k-muted)", // unused: leaves take their bucket's colour
};
const LINK_ALPHA = { idle: 0.42, on: 0.72, off: 0.08 };
const nodeColor = (n: FlowNode) => (n.kind === "leaf" ? COLOR[n.bucket!] : COLOR[n.kind]);

const pctOf = (p: number, base: number) => `${Math.round((p / base) * 100)}%`;

/** Is `n` on the path through `a`? (income pool ↔ everything; bucket ↔ its categories) */
function related(n: FlowNode, a: FlowNode): boolean {
  if (n.id === a.id || a.col === 0 || n.col === 0) return true;
  if (a.col === 1) return n.bucket === a.id;
  if (n.col === 1) return a.bucket === n.id;
  return false;
}
const linkOn = (l: FlowLink, a: FlowNode) =>
  a.col === 0 ? true : a.col === 1 ? l.bucket === a.id : l.target === a.id || l.target === a.bucket;

export function MoneyFlow({ s, style }: { s: CycleSummary; style?: CSSProperties }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const narrow = width < 520;
  const m = flowLayout(s, {
    width,
    labelGutter: narrow ? 118 : 180,
    nodeWidth: 10,
    nodePadding: 14,
    plotHeight: narrow ? 260 : 300,
    midLabel: 46,
    leafLabel: 42,
  });
  const nodes = m?.nodes ?? [];
  const { index, setIndex, containerProps } = useChartCursor(nodes.length, null, 0);
  const active = index != null ? nodes[index] : undefined;
  const midX = nodes.find((n) => n.col === 1)?.x0 ?? width / 2;
  const rightX = nodes.find((n) => n.col === 2)?.x0 ?? width;
  const bucketName = (id?: string) => nodes.find((n) => n.id === id)?.name;
  const sources = new Map(nodes.filter((n) => n.col === 0).map((n) => [n.id, n]));
  const gradId = (l: FlowLink) => `flow-${l.key.replace(/[^\w-]/g, "_")}`;

  const outgo = s.spentPaise + s.investedPaise;
  const headline =
    s.incomePaise <= 0 && outgo <= 0 ? (
      "Nothing in or out this cycle yet."
    ) : outgo > s.incomePaise ? (
      <span className="flex items-center gap-1.5 font-semibold text-over">
        <Icon name="over" size={18} strokeWidth={2.6} />
        <span>
          {s.investedPaise > 0 ? "Spending and investing came to" : "You spent"}{" "}
          <Amount paise={outgo - s.incomePaise} round /> more than came in.
        </span>
      </span>
    ) : s.investedPaise > 0 ? (
      <>
        <span className="font-semibold text-accent">
          You put away {pctOf(s.incomePaise - s.spentPaise, s.incomePaise)}
        </span>{" "}
        of what came in — {pctOf(s.investedPaise, s.incomePaise)} invested,{" "}
        {pctOf(s.keptPaise, s.incomePaise)} kept.
      </>
    ) : (
      <>
        <span className="font-semibold text-accent">
          You kept {pctOf(s.keptPaise, s.incomePaise)}
        </span>{" "}
        of what came in.
      </>
    );

  return (
    <ChartCard
      id="flow"
      style={style}
      title="Money in, money out"
      subtitle={headline}
      table={
        m && (
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col">Flow</th>
                <th scope="col">Amount</th>
                <th scope="col">Of income</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((n) => (
                <tr key={n.id}>
                  <th
                    scope="row"
                    className="!font-sans !text-sm !tracking-normal !text-ink !normal-case"
                  >
                    {n.col === 2 ? `${bucketName(n.bucket)} → ` : ""}
                    {n.name}
                  </th>
                  <td>
                    <Amount paise={n.paise} round />
                  </td>
                  <td>{pctOf(n.paise, m.base)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    >
      <div ref={ref}>
        {width > 0 && !m ? (
          <p className="text-muted">Add income or an expense to see where it flows.</p>
        ) : (
          m && (
            <>
              <div
                {...containerProps}
                role="group"
                aria-label="Money flow from income to spending and savings. Use the left and right arrow keys to read each step."
                aria-describedby="flow-readout"
                className="relative w-full rounded-2xl outline-offset-4"
                style={{ height: m.height }}
              >
                <svg
                  width={width}
                  height={m.height}
                  aria-hidden="true"
                  className="absolute inset-0 overflow-visible"
                >
                  <defs>
                    {/* First-hop flows fade from the source colour into the bucket they feed. */}
                    {m.links
                      .filter((l) => sources.has(l.source))
                      .map((l) => {
                        const src = sources.get(l.source)!;
                        return (
                          <linearGradient
                            key={l.key}
                            id={gradId(l)}
                            gradientUnits="userSpaceOnUse"
                            x1={src.x1}
                            x2={midX}
                            y1={0}
                            y2={0}
                          >
                            <stop offset="0%" style={{ stopColor: nodeColor(src) }} />
                            <stop offset="100%" style={{ stopColor: COLOR[l.bucket] }} />
                          </linearGradient>
                        );
                      })}
                  </defs>
                  {m.links.map((l) => {
                    const alpha = active
                      ? linkOn(l, active)
                        ? LINK_ALPHA.on
                        : LINK_ALPHA.off
                      : LINK_ALPHA.idle;
                    return (
                      <path
                        key={l.key}
                        d={l.path}
                        fill="none"
                        strokeWidth={l.width}
                        onPointerEnter={() => setIndex(nodes.findIndex((n) => n.id === l.target))}
                        style={{
                          stroke: sources.has(l.source) ? `url(#${gradId(l)})` : COLOR[l.bucket],
                          strokeOpacity: alpha,
                          transition: "stroke-opacity 150ms",
                        }}
                      />
                    );
                  })}
                  {nodes.map((n, i) => (
                    <rect
                      key={n.id}
                      x={n.x0}
                      y={n.y0}
                      width={n.x1 - n.x0}
                      height={Math.max(2, n.y1 - n.y0)}
                      rx={3}
                      onPointerEnter={() => setIndex(i)}
                      style={{
                        fill: nodeColor(n),
                        opacity: active && !related(n, active) ? 0.35 : 1,
                        transition: "opacity 150ms",
                      }}
                    />
                  ))}
                </svg>

                {/* Labels are HTML: they wrap/truncate safely, honour hide-amounts, and render emoji cleanly. */}
                {nodes.map((n, i) => {
                  const left = n.x1 + (n.col === 2 ? 10 : 8);
                  const maxW =
                    n.col === 0 ? midX - left - 6 : n.col === 1 ? rightX - left - 6 : width - left;
                  const top = n.col === 2 ? (n.y0 + n.y1) / 2 - 19 : n.y0 + 2;
                  return (
                    <div
                      key={n.id}
                      aria-hidden="true"
                      onPointerEnter={() => setIndex(i)}
                      className={`absolute flex flex-col leading-tight transition-opacity [text-shadow:0_1px_3px_var(--k-surface)] ${
                        active && !related(n, active) ? "opacity-40" : ""
                      }`}
                      style={{ left, top, maxWidth: Math.max(48, maxW) }}
                    >
                      <span
                        className={`truncate font-semibold ${narrow ? "text-[0.8125rem]" : "text-sm"}`}
                      >
                        {n.emoji && <span>{n.emoji} </span>}
                        {n.name}
                      </span>
                      <span className="truncate text-[0.8125rem] text-muted">
                        <Amount paise={n.paise} round className="text-ink/90" />{" "}
                        <span className="font-mono">{pctOf(n.paise, m.base)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>

              <p
                id="flow-readout"
                aria-live="polite"
                className="mt-4 flex min-h-12 flex-wrap items-baseline gap-x-3 rounded-2xl bg-raised px-4 py-3"
              >
                {active ? (
                  <>
                    <span className="font-semibold">
                      {active.emoji && <span aria-hidden="true">{active.emoji} </span>}
                      {active.col === 2 && `${bucketName(active.bucket)} → `}
                      {active.name}
                    </span>
                    <span className="text-lg font-extrabold">
                      <Amount paise={active.paise} round />
                    </span>
                    <span className="text-muted">
                      {pctOf(active.paise, m.base)} of {m.income > 0 ? "income" : "the total"}
                    </span>
                  </>
                ) : (
                  <span className="text-muted">Tap, hover or tab to a flow for details.</span>
                )}
              </p>
            </>
          )
        )}
      </div>
    </ChartCard>
  );
}
