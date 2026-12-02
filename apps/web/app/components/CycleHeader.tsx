import { DEFAULT_CYCLE_START_DAY, cycleFor, shiftCycle } from "@kharcha/shared";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useMe } from "../data/hooks";
import { today as getToday } from "../lib/api";
import { Icon } from "./Icon";

/** The cycle a screen shows: `?cycle=YYYY-MM-DD` (any day in it), else the current one. */
export function useCycleParam() {
  const me = useMe();
  const startDay = me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY;
  const current = cycleFor(getToday(), startDay);

  const [params, setParams] = useSearchParams();
  const requested = params.get("cycle");
  const cycle =
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? cycleFor(requested, startDay) : current;
  const isCurrent = cycle.start === current.start;

  const goTo = (start: string) =>
    setParams(start === current.start ? {} : { cycle: start }, { preventScrollReset: true });

  /** Search string that keeps this cycle when linking to another cycle-aware screen. */
  const search = isCurrent ? "" : `?cycle=${cycle.start}`;

  return { cycle, current, isCurrent, startDay, goTo, search };
}

/** Page header with previous/next cycle buttons. */
export function CycleHeader({
  eyebrow,
  title,
  nav,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  nav: ReturnType<typeof useCycleParam>;
}) {
  const { cycle, current, isCurrent, startDay, goTo } = nav;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="label">{eyebrow}</p>
        <h1 className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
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
  );
}
