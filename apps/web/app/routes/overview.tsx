import type { ReactNode } from "react";
import {
  cycleFor,
  formatDayMonth,
  formatPaise,
  shiftCycle,
  type Category,
  type CategorySummary,
  type CycleSummary,
} from "@kharcha/shared";
import { TxRowButton } from "../components/TxRow";
import { Link, useSearchParams } from "react-router";
import { Amount } from "../components/Amount";
import { Icon } from "../components/Icon";
import { LoadError } from "../components/LoadError";
import { BudgetLineKey, LIMIT_MARK, Meter, PACE_MARK, meterScale } from "../components/Meter";
import { today as getToday } from "../lib/api";
import {
  useCategories,
  useCycleHistory,
  useMe,
  useRecentTransactions,
  useSummary,
  useWeekdayRhythm,
} from "../data/hooks";
import { CycleHistory } from "../components/charts/CycleHistory";
import { InvestingCard } from "../components/InvestingCard";
import { DailyChart } from "../components/charts/DailyChart";
import { CategoryDonut } from "../components/charts/CategoryDonut";
import { MoneyFlow } from "../components/charts/MoneyFlow";
import { PaceChart } from "../components/charts/PaceChart";
import { WeekdayChart } from "../components/charts/WeekdayChart";
import { usePrefs } from "../lib/prefs";

export function meta() {
  return [{ title: "Overview · Kharcha" }];
}

export default function Overview() {
  const me = useMe();
  const startDay = me.data?.settings.cycleStartDay ?? 7;
  const today = getToday();
  const current = cycleFor(today, startDay);

  const [params, setParams] = useSearchParams();
  const requested = params.get("cycle");
  const cycle =
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? cycleFor(requested, startDay) : current;
  const isCurrent = cycle.start === current.start;

  const goTo = (start: string) =>
    setParams(start === current.start ? {} : { cycle: start }, { preventScrollReset: true });

  const summary = useSummary(cycle.start);
  const rhythm = useWeekdayRhythm(cycle.start);
  const history = useCycleHistory(cycle.start);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      {/* Cycle header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">
            Budget cycle
            {summary.data?.progress.phase === "current" &&
              ` · Day ${summary.data.progress.elapsed} of ${cycle.days}`}
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">
            {formatDayMonth(cycle.start)} – {formatDayMonth(cycle.end)}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {!isCurrent && (
            <button
              type="button"
              onClick={() => goTo(current.start)}
              className="press h-12 rounded-2xl border-2 border-edge px-4 font-semibold hover:border-ink"
            >
              This cycle
            </button>
          )}
          <button
            type="button"
            onClick={() => goTo(shiftCycle(cycle, -1, startDay).start)}
            aria-label="Previous cycle"
            className="press grid size-12 place-items-center rounded-2xl bg-surface hover:bg-raised"
          >
            <Icon name="chevronLeft" size={24} />
          </button>
          <button
            type="button"
            onClick={() => goTo(shiftCycle(cycle, 1, startDay).start)}
            disabled={isCurrent}
            aria-label="Next cycle"
            className="press grid size-12 place-items-center rounded-2xl bg-surface hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="chevronRight" size={24} />
          </button>
        </div>
      </header>

      {summary.isError ? (
        <LoadError title="Couldn’t load this cycle" onRetry={() => void summary.refetch()} />
      ) : !summary.data ? (
        <OverviewSkeleton />
      ) : (
        <div
          className={`flex flex-col gap-6 transition-opacity lg:gap-8 ${summary.isPlaceholderData ? "opacity-60" : ""}`}
          aria-busy={summary.isPlaceholderData}
        >
          <Hero s={summary.data} />

          {/* The everyday answers first. Phone: Recent → Categories → Investing. Wide: Categories left, the rest right. */}
          <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] lg:grid-rows-[auto_1fr] lg:gap-8">
            <div className="lg:col-start-2 lg:row-start-1">
              <Recent />
            </div>
            <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
              <Categories s={summary.data} />
            </div>
            <div className="lg:col-start-2 lg:row-start-2">
              <InvestingCard s={summary.data} history={history.data} />
            </div>
          </div>

          <section aria-label="Charts" className="flex flex-col gap-6 lg:gap-8">
            <PaceChart s={summary.data} />
            <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-8">
              <CategoryDonut s={summary.data} />
              <DailyChart s={summary.data} />
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] lg:gap-8">
              {history.data ? (
                <CycleHistory data={history.data} />
              ) : history.isError ? (
                <LoadError
                  compact
                  title="Couldn’t load past cycles"
                  onRetry={() => void history.refetch()}
                />
              ) : (
                <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
              )}
              {rhythm.data ? (
                <WeekdayChart data={rhythm.data} />
              ) : rhythm.isError ? (
                <LoadError
                  compact
                  title="Couldn’t load weekly rhythm"
                  onRetry={() => void rhythm.refetch()}
                />
              ) : (
                <div className="h-80 animate-pulse rounded-[2rem] bg-surface" />
              )}
            </div>
            <MoneyFlow s={summary.data} />
          </section>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Hero({ s }: { s: CycleSummary }) {
  const cap = s.capPaise;
  const current = s.progress.phase === "current";
  const ahead = s.aheadOfPacePaise ?? 0;
  const scale = cap ? meterScale([s.spentPaise / cap]) : 1;

  return (
    <section aria-labelledby="spent-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
      {/* Headline: spent, against the cap, with one status pill */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="spent-h" className="label">
            Spent
          </h2>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-5xl leading-none font-extrabold tracking-tighter sm:text-6xl">
              <Amount paise={s.spentPaise} countUp round />
            </span>
            {cap != null && (
              <span className="text-lg text-muted">
                of <Amount paise={cap} round className="font-semibold text-ink" />
              </span>
            )}
          </p>
        </div>
        <CapPill s={s} />
      </div>

      {cap != null ? (
        <div className="mt-5">
          <Meter
            animate
            size="lg"
            ratio={s.spentPaise / cap}
            scale={scale}
            status={s.capStatus === "none" ? "ok" : s.capStatus}
            marker={current ? s.progress.ratio : undefined}
            markerLabel="Steady pace for today"
            label={`Spent ${formatPaise(s.spentPaise, { round: true })} of ${formatPaise(cap)} cap`}
          />
          {current && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
              <p
                className={`flex items-center gap-1.5 font-semibold ${ahead > 0 ? "text-near" : "text-accent"}`}
              >
                <Icon name={ahead > 0 ? "trendUp" : "check"} size={16} strokeWidth={2.6} />
                <span>
                  {ahead > 0 ? "Ahead of" : "Under"} steady pace by{" "}
                  <Amount paise={Math.abs(ahead)} round />
                </span>
              </p>
              <ul className="flex items-center gap-4 text-muted">
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className={`inline-block h-3.5 ${PACE_MARK}`} />
                  Steady pace today
                </li>
                {scale > 1 && (
                  <li className="flex items-center gap-2">
                    <span aria-hidden="true" className={`inline-block h-3.5 ${LIMIT_MARK}`} />
                    Cap
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 text-muted">
          No overall cap set.{" "}
          <Link to="/budgets" className="font-semibold text-accent underline underline-offset-4">
            Set one
          </Link>{" "}
          to track pace.
        </p>
      )}

      {/* Facts: four numbers that answer "what now?" — each with one line of context */}
      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t-2 border-line pt-5 lg:grid-cols-4 lg:gap-0 lg:[&>div+div]:border-l-2 lg:[&>div+div]:border-line lg:[&>div+div]:pl-6">
        <LeftFact s={s} />
        <Fact
          label="Income"
          hint={
            s.incomePaise <= 0
              ? "None logged yet"
              : s.investedPaise > 0
                ? `${pctOf(s.spentPaise, s.incomePaise)} spent · ${pctOf(s.investedPaise, s.incomePaise)} invested`
                : `${pctOf(s.spentPaise, s.incomePaise)} of it spent`
          }
        >
          <Amount paise={s.incomePaise} round />
        </Fact>
        <Fact
          label="Kept"
          tone={s.keptPaise < 0 ? "over" : undefined}
          hint={
            s.keptPaise < 0
              ? s.investedPaise > 0
                ? "Spent + invested more than came in"
                : "Spent more than came in"
              : s.incomePaise > 0
                ? s.investedPaise > 0
                  ? `${pctOf(s.keptPaise + s.investedPaise, s.incomePaise)} saved, incl. investing`
                  : `${pctOf(s.keptPaise, s.incomePaise)} savings rate`
                : undefined
          }
        >
          <Amount paise={s.keptPaise} round />
        </Fact>
        {current ? (
          <ForecastFact s={s} />
        ) : (
          <Fact label="Daily average" hint={`Over ${s.cycle.days} days`}>
            <Amount paise={Math.round(s.spentPaise / Math.max(1, s.cycle.days))} round />
          </Fact>
        )}
      </dl>
    </section>
  );
}

const pctOf = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

function CapPill({ s }: { s: CycleSummary }) {
  if (s.capPaise == null) return null;
  const pct = Math.round((s.spentPaise / s.capPaise) * 100);
  const look =
    s.capStatus === "over"
      ? { icon: "over" as const, tone: "text-over", text: "Over cap" }
      : s.capStatus === "near"
        ? { icon: "alert" as const, tone: "text-near", text: `${pct}% of cap` }
        : { icon: "check" as const, tone: "text-accent", text: `${pct}% of cap` };
  return (
    <p
      className={`flex h-10 items-center gap-1.5 rounded-full bg-raised px-4 text-sm font-bold ${look.tone}`}
    >
      <Icon name={look.icon} size={16} strokeWidth={2.6} />
      {look.text}
    </p>
  );
}

/** What's left under the cap, and what that means per day. */
function LeftFact({ s }: { s: CycleSummary }) {
  const current = s.progress.phase === "current";
  if (s.leftPaise == null) {
    const avg = Math.round(s.spentPaise / Math.max(1, s.progress.elapsed));
    return (
      <Fact label="Per day so far" hint={`Across ${s.progress.elapsed} days`}>
        <Amount paise={avg} round />
      </Fact>
    );
  }
  if (s.leftPaise < 0) {
    return (
      <Fact
        label="Over cap"
        tone="over"
        hint={current ? "Anything more adds to it" : "Cycle closed over cap"}
      >
        <Amount paise={-s.leftPaise} round />
      </Fact>
    );
  }
  // Days still to spend in, counting today.
  const daysLeft = s.cycle.days - s.progress.elapsed + 1;
  return (
    <Fact
      label={current ? "Left to spend" : "Under cap by"}
      hint={
        current ? (
          <>
            <Amount
              paise={Math.floor(s.leftPaise / daysLeft)}
              round
              className="font-semibold text-ink"
            />
            /day for {daysLeft} {daysLeft === 1 ? "day" : "days"}
          </>
        ) : (
          "Nice — the cycle closed under cap"
        )
      }
    >
      <Amount paise={s.leftPaise} round />
    </Fact>
  );
}

function ForecastFact({ s }: { s: CycleSummary }) {
  const over = s.capPaise != null ? s.forecastPaise - s.capPaise : null;
  return (
    <Fact
      label={`Likely by ${formatDayMonth(s.cycle.end)}`}
      tone={over != null && over > 0 ? "near" : undefined}
      hint={
        over == null ? (
          "At your current pace"
        ) : over > 0 ? (
          <span className="flex items-center gap-1 font-semibold text-near">
            <Icon name="alert" size={14} strokeWidth={2.6} />
            <span>
              <Amount paise={over} round /> over cap
            </span>
          </span>
        ) : (
          <>
            <Amount paise={-over} round /> under cap
          </>
        )
      }
    >
      <Amount paise={s.forecastPaise} round />
    </Fact>
  );
}

function Fact({
  label,
  hint,
  tone,
  children,
}: {
  label: string;
  hint?: ReactNode;
  tone?: "over" | "near";
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="label">{label}</dt>
      <dd
        className={`text-2xl font-extrabold tracking-tight sm:text-3xl ${
          tone === "over" ? "text-over" : tone === "near" ? "text-near" : ""
        }`}
      >
        {children}
      </dd>
      {hint && <dd className="text-sm text-muted">{hint}</dd>}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Categories({ s }: { s: CycleSummary }) {
  const scale = meterScale(s.categories.map((c) => c.ratio));
  return (
    <section aria-labelledby="cat-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
      <SectionHeader id="cat-h" title="Categories" link={{ to: "/budgets", label: "Budgets" }} />
      {scale > 1 && <BudgetLineKey />}
      {s.categories.length === 0 ? (
        <p className="mt-6 text-muted">No spending in this cycle yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col">
          {s.categories.map((c) => (
            <CategoryRow key={c.category.id} c={c} scale={scale} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CategoryRow({ c, scale }: { c: CategorySummary; scale: number }) {
  const { hideAmounts } = usePrefs();
  const limit = c.limitPaise;
  return (
    <li className="flex flex-col gap-2.5 border-b-2 border-line py-4 last:border-b-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-4">
        <p className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="text-xl leading-none">
            {c.category.emoji}
          </span>
          <span className="truncate text-lg font-semibold">{c.category.name}</span>
          {c.category.nature === "fixed" && (
            <span className="rounded-md bg-raised px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold tracking-wider text-muted">
              FIXED
            </span>
          )}
        </p>
        <p className="shrink-0 text-right">
          <Amount paise={c.spentPaise} round className="text-lg font-bold" />
          {limit != null && (
            <span className="text-muted">
              {" "}
              / <Amount paise={limit} round />
            </span>
          )}
        </p>
      </div>

      {limit != null && (
        <>
          <Meter
            ratio={c.ratio ?? 0}
            status={c.status}
            scale={scale}
            label={
              hideAmounts
                ? `${c.category.name} budget`
                : `${c.category.name}: ${formatPaise(c.spentPaise, { round: true })} of ${formatPaise(limit)}`
            }
          />
          <StatusLine c={c} />
        </>
      )}
    </li>
  );
}

function StatusLine({ c }: { c: CategorySummary }) {
  const pct = Math.round((c.ratio ?? 0) * 100);
  if (c.status === "over") {
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-over">
        <Icon name="over" size={16} strokeWidth={2.6} />
        <span>
          Over by <Amount paise={c.spentPaise - c.limitPaise!} round />
        </span>
      </p>
    );
  }
  if (c.status === "near") {
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-near">
        <Icon name="alert" size={16} strokeWidth={2.6} />
        <span>
          {pct}% used · <Amount paise={c.limitPaise! - c.spentPaise} round /> left
        </span>
      </p>
    );
  }
  return (
    <p className="text-sm text-muted">
      {pct}% used · <Amount paise={c.limitPaise! - c.spentPaise} round /> left
    </p>
  );
}

/* ------------------------------------------------------------------ */

function Recent() {
  const recent = useRecentTransactions(6);
  const categories = useCategories();
  const byId = new Map<string, Category>((categories.data ?? []).map((c) => [c.id, c]));
  const today = getToday();

  return (
    <section aria-labelledby="recent-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
      <SectionHeader
        id="recent-h"
        title="Recent"
        link={{ to: "/transactions", label: "All activity" }}
      />
      {recent.isPending ? (
        <ul className="mt-4 flex flex-col gap-3" aria-label="Loading">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="h-14 animate-pulse rounded-2xl bg-raised" />
          ))}
        </ul>
      ) : recent.isError ? (
        <p className="mt-6 text-muted">
          Couldn’t load recent entries.{" "}
          <button
            type="button"
            onClick={() => void recent.refetch()}
            className="font-semibold text-accent underline"
          >
            Try again
          </button>
        </p>
      ) : recent.data.length === 0 ? (
        <p className="mt-6 text-muted">
          Nothing here yet. Add your first entry with{" "}
          <span className="font-semibold text-ink">+ Add</span>.
        </p>
      ) : (
        <ul className="-mx-3 mt-2 flex flex-col">
          {recent.data.map((t) => (
            <li key={t.id}>
              <TxRowButton
                t={t}
                category={t.categoryId ? byId.get(t.categoryId) : undefined}
                today={today}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */

function SectionHeader({
  id,
  title,
  link,
}: {
  id: string;
  title: string;
  link: { to: string; label: string };
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 id={id} className="text-2xl font-extrabold tracking-tight">
        {title}
      </h2>
      <Link
        to={link.to}
        className="press group -mr-3 flex h-11 items-center gap-1.5 rounded-xl px-3 font-semibold text-accent hover:bg-raised"
      >
        {link.label}
        <Icon
          name="arrowRight"
          size={18}
          className="transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading overview">
      <div className="h-80 animate-pulse rounded-[2rem] bg-surface" />
      <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
    </div>
  );
}
