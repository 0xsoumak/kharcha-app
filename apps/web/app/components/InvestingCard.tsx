import type { CycleSummary } from "@kharcha/shared";
import { Link } from "react-router";
import type { CycleTotal } from "@kharcha/shared";
import { Amount } from "./Amount";
import { Icon } from "./Icon";

/** Same teal as the "Invested" bucket in the money-flow chart. */
const INVEST = "#00a888";
const MAX_ROWS = 5;

const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

/** How much went into investments this cycle, and where. */
export function InvestingCard({ s, history }: { s: CycleSummary; history?: CycleTotal[] }) {
  const total = s.investedPaise;
  const rows = s.investments.slice(0, MAX_ROWS);
  const restPaise = total - rows.reduce((t, r) => t + r.paise, 0);
  const restCount = s.investments.length - rows.length;
  const top = Math.max(1, ...rows.map((r) => r.paise), restPaise);

  const finished = (history ?? []).filter((c) => c.phase === "past");
  const sixTotal = (history ?? []).reduce((t, c) => t + c.investedPaise, 0);
  const avg = finished.length
    ? finished.reduce((t, c) => t + c.investedPaise, 0) / finished.length
    : null;

  return (
    <section aria-labelledby="invest-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <h2 id="invest-h" className="text-2xl font-extrabold tracking-tight">
          Investing
        </h2>
        <Link
          to="/transactions?type=investment"
          className="press group -mr-3 flex h-11 items-center gap-1.5 rounded-xl px-3 font-semibold text-accent hover:bg-raised"
        >
          All
          <Icon
            name="arrowRight"
            size={18}
            className="transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      </div>

      {total <= 0 ? (
        <p className="mt-4 text-muted">
          Nothing invested this cycle yet. Add one with{" "}
          <span className="font-semibold text-ink">+ Add → Invest</span>.
        </p>
      ) : (
        <>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
            <span className="text-4xl font-extrabold tracking-tight">
              <Amount paise={total} round />
            </span>
            {s.incomePaise > 0 && (
              <span className="text-muted">{pct(total, s.incomePaise)} of income</span>
            )}
          </p>

          <ul className="mt-5 flex flex-col gap-3.5" aria-label="Where it went">
            {rows.map((r) => (
              <Row
                key={r.category.id}
                emoji={r.category.emoji}
                name={r.category.name}
                paise={r.paise}
                total={total}
                top={top}
              />
            ))}
            {restPaise > 0 && (
              <Row
                emoji={restCount === 0 ? "❔" : "➕"}
                name={restCount === 0 ? "Uncategorised" : `${restCount} more`}
                paise={restPaise}
                total={total}
                top={top}
              />
            )}
          </ul>
        </>
      )}

      {sixTotal > 0 && (
        <p className="mt-5 border-t-2 border-line pt-4 text-sm text-muted">
          Last 6 cycles: <Amount paise={sixTotal} round className="font-semibold text-ink" />
          {avg != null && (
            <>
              {" · "}about{" "}
              <Amount paise={Math.round(avg)} round className="font-semibold text-ink" /> a cycle
            </>
          )}
        </p>
      )}
    </section>
  );
}

function Row({
  emoji,
  name,
  paise,
  total,
  top,
}: {
  emoji: string;
  name: string;
  paise: number;
  total: number;
  top: number;
}) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 font-semibold">
          <span aria-hidden="true">{emoji} </span>
          {name}
        </span>
        <span className="shrink-0 whitespace-nowrap">
          <Amount paise={paise} round className="font-bold" />{" "}
          <span className="font-mono text-sm text-muted">{pct(paise, total)}</span>
        </span>
      </div>
      {/* Bar length is relative to the biggest row, so small ones stay visible. Decorative — numbers carry it. */}
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-raised">
        <div
          className="h-full rounded-full"
          style={{ width: `${(paise / top) * 100}%`, background: INVEST }}
        />
      </div>
    </li>
  );
}
