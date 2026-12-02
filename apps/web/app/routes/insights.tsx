import { formatDayMonth } from "@kharcha/shared";
import { CycleHeader, useCycleParam } from "../components/CycleHeader";
import { LoadError } from "../components/LoadError";
import { CategoryDonut } from "../components/charts/CategoryDonut";
import { CycleHistory } from "../components/charts/CycleHistory";
import { DailyChart } from "../components/charts/DailyChart";
import { MoneyFlow } from "../components/charts/MoneyFlow";
import { PaceChart } from "../components/charts/PaceChart";
import { WeekdayChart } from "../components/charts/WeekdayChart";
import { useCycleHistory, useSummary, useWeekdayRhythm } from "../data/hooks";

export function meta() {
  return [{ title: "Insights · Kharcha" }];
}

/** The deeper look: how this cycle is pacing, where it went, and how it compares. */
export default function Insights() {
  const nav = useCycleParam();
  const { cycle } = nav;
  const summary = useSummary(cycle.start);
  const rhythm = useWeekdayRhythm(cycle.start);
  const history = useCycleHistory(cycle.start);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <CycleHeader
        nav={nav}
        eyebrow={
          <>
            {formatDayMonth(cycle.start)} – {formatDayMonth(cycle.end)}
            {summary.data?.progress.phase === "current" &&
              ` · Day ${summary.data.progress.elapsed} of ${cycle.days}`}
          </>
        }
        title="Insights"
      />

      {summary.isError ? (
        <LoadError title="Couldn’t load this cycle" onRetry={() => void summary.refetch()} />
      ) : !summary.data ? (
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading insights">
          <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
            <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
          </div>
        </div>
      ) : (
        <div
          className={`flex flex-col gap-6 transition-opacity lg:gap-8 ${summary.isPlaceholderData ? "opacity-60" : ""}`}
          aria-busy={summary.isPlaceholderData}
        >
          <PaceChart s={summary.data} />
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:gap-8">
            <CategoryDonut s={summary.data} />
            <DailyChart s={summary.data} />
          </div>
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.35fr_1fr] lg:gap-8">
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
        </div>
      )}
    </div>
  );
}
