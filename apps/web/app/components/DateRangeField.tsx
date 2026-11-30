import { Popover } from "@base-ui/react/popover";
import {
  addDays,
  cycleFor,
  diffDays,
  formatDayMonth,
  shiftCycle,
  type LocalDate,
} from "@kharcha/shared";
import dayjs from "dayjs";
import { useEffect, useId, useRef, useState } from "react";
import { DayPicker, type ClassNames } from "react-day-picker";
import { CLASSES, DAY_LABELS, fromDate, toDate } from "./DatePopover";
import { Icon } from "./Icon";

export const RANGE_PRESETS = [
  { key: "cycle", label: "This cycle" },
  { key: "last-cycle", label: "Last cycle" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "3m", label: "Last 3 months" },
  { key: "6m", label: "Last 6 months" },
  { key: "ytd", label: "This year" },
  { key: "12m", label: "Last 12 months" },
  { key: "all", label: "All time" },
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number]["key"];
export type RangeValue =
  { preset: RangePreset } | { preset: "custom"; from: LocalDate; to: LocalDate };

export const isRangePreset = (v: string | null): v is RangePreset =>
  RANGE_PRESETS.some((p) => p.key === v);

/** The days a preset covers, both ends inclusive. `undefined` for "All time". */
export function presetDates(
  preset: RangePreset,
  today: LocalDate,
  startDay: number,
): { from: LocalDate; to: LocalDate } | undefined {
  const monthsBack = (n: number) =>
    dayjs(today).subtract(n, "month").add(1, "day").format("YYYY-MM-DD") as LocalDate;
  const current = cycleFor(today, startDay);
  switch (preset) {
    case "cycle":
      return { from: current.start, to: today };
    case "last-cycle": {
      const c = shiftCycle(current, -1, startDay);
      return { from: c.start, to: c.end };
    }
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "3m":
      return { from: monthsBack(3), to: today };
    case "6m":
      return { from: monthsBack(6), to: today };
    case "ytd":
      return { from: `${today.slice(0, 4)}-01-01` as LocalDate, to: today };
    case "12m":
      return { from: monthsBack(12), to: today };
    case "all":
      return undefined;
  }
}

/** "1 Sept – 30 Nov", with years only when they aren't this year's. */
export function formatRange(from: LocalDate, to: LocalDate, today: LocalDate): string {
  const fmt = (d: LocalDate) =>
    d.slice(0, 4) === today.slice(0, 4)
      ? formatDayMonth(d)
      : `${formatDayMonth(d)} ${d.slice(0, 4)}`;
  return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}

export function rangeLabel(value: RangeValue, today: LocalDate): string {
  return value.preset === "custom"
    ? formatRange(value.from, value.to, today)
    : RANGE_PRESETS.find((p) => p.key === value.preset)!.label;
}

/** Range days: a continuous band between two accent ends. */
const RANGE_CLASSES: Partial<ClassNames> = {
  ...CLASSES,
  day: "px-0 py-0.5 text-center",
  day_button:
    "grid h-10 w-11 cursor-pointer place-items-center rounded-xl font-semibold tabular-nums transition-colors hover:bg-edge",
  selected: "",
  range_middle:
    "[&>button]:rounded-none [&>button]:bg-accent/20 [&>button]:text-ink [&>button]:hover:bg-accent/35",
  range_start:
    "[&>button]:rounded-r-none [&>button]:bg-accent [&>button]:text-on-accent [&>button]:hover:bg-accent",
  range_end:
    "[&>button]:rounded-l-none [&>button]:bg-accent [&>button]:text-on-accent [&>button]:hover:bg-accent",
};

function useWide(query: string) {
  const get = () => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  const [wide, setWide] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return wide;
}

/**
 * "When" filter: a trigger that opens quick ranges beside a range calendar.
 * A quick range applies at once; calendar picks apply with the Apply button.
 */
export function DateRangeField({
  label,
  value,
  onChange,
  today,
  startDay,
  className = "",
}: {
  label: string;
  value: RangeValue;
  onChange: (value: RangeValue) => void;
  today: LocalDate;
  startDay: number;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const labelId = useId();
  const twoMonths = useWide("(min-width: 56rem)");

  const applied =
    value.preset === "custom"
      ? { from: value.from, to: value.to }
      : presetDates(value.preset, today, startDay);

  // Draft lives while the popover is open: a half-picked range has no `to` yet.
  const [draft, setDraft] = useState<{ from?: LocalDate; to?: LocalDate }>({});
  const [draftPreset, setDraftPreset] = useState<RangeValue["preset"]>(value.preset);
  function openChange(o: boolean) {
    if (o) {
      setDraft(applied ?? {});
      setDraftPreset(value.preset);
    }
    setOpen(o);
  }

  function pickPreset(key: RangePreset) {
    onChange({ preset: key });
    setOpen(false);
  }

  function pickDay(d: Date) {
    const day = fromDate(d);
    setDraftPreset("custom");
    setDraft((prev) =>
      !prev.from || prev.to
        ? { from: day }
        : day < prev.from
          ? { from: day, to: prev.from }
          : { from: prev.from, to: day },
    );
  }

  function apply() {
    if (!draft.from) return;
    onChange({ preset: "custom", from: draft.from, to: draft.to ?? draft.from });
    setOpen(false);
  }

  const anchorDay = draft.to ?? draft.from ?? today;
  const anchorMonth = toDate(anchorDay);
  const defaultMonth =
    twoMonths && anchorDay.slice(0, 7) !== today.slice(0, 7)
      ? anchorMonth
      : dayjs(anchorMonth)
          .subtract(twoMonths ? 1 : 0, "month")
          .toDate();
  const single = !!draft.from && (!draft.to || draft.to === draft.from);
  const days = draft.from ? diffDays(draft.from, draft.to ?? draft.from) + 1 : 0;

  return (
    <div className={className}>
      <p id={labelId} className="label">
        {label}
      </p>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => openChange(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${labelId}-v`}
        data-popup-open={open ? "" : undefined}
        className="press field-focus mt-1.5 flex h-12 w-full cursor-pointer items-center gap-2 rounded-2xl border-2 border-edge bg-surface pr-3 pl-4 text-left font-semibold hover:border-ink"
      >
        <Icon name="calendar" size={18} className="shrink-0 text-muted" />
        <span id={`${labelId}-v`} className="min-w-0 flex-1 truncate">
          {rangeLabel(value, today)}
        </span>
        <Icon
          name="chevronRight"
          size={18}
          className={`shrink-0 text-muted transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
        />
      </button>

      <Popover.Root open={open} onOpenChange={openChange}>
        <Popover.Portal>
          <Popover.Positioner
            anchor={triggerRef}
            side="bottom"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            className="z-[60]"
          >
            <Popover.Popup
              finalFocus={triggerRef}
              aria-label={`${label}: pick a date range`}
              className="flex max-h-(--available-height) max-w-[calc(100vw-1.5rem)] origin-(--transform-origin) flex-col overflow-y-auto overscroll-contain rounded-3xl border-2 border-edge bg-raised shadow-2xl transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none sm:flex-row"
            >
              {/* Quick ranges: a scrolling chip row on phones, a list beside the calendar on wider screens. */}
              <div
                role="group"
                aria-label="Quick ranges"
                className="flex shrink-0 gap-1.5 overflow-x-auto border-b-2 border-line p-3 sm:w-48 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:border-r-2 sm:border-b-0"
              >
                {RANGE_PRESETS.map((p) => {
                  const active = draftPreset === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => pickPreset(p.key)}
                      className={`press flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-left font-medium whitespace-nowrap ${
                        active
                          ? "bg-accent/15 text-accent"
                          : "border-2 border-edge hover:bg-edge sm:border-0"
                      }`}
                    >
                      <span className="hidden w-4 shrink-0 place-items-center sm:grid">
                        {active && <Icon name="check" size={16} strokeWidth={3} />}
                      </span>
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col p-3">
                <DayPicker
                  mode="range"
                  selected={
                    draft.from
                      ? { from: toDate(draft.from), to: draft.to ? toDate(draft.to) : undefined }
                      : undefined
                  }
                  onSelect={(_, d) => pickDay(d)}
                  defaultMonth={defaultMonth}
                  numberOfMonths={twoMonths ? 2 : 1}
                  disabled={{ after: toDate(today) }}
                  endMonth={toDate(today)}
                  today={toDate(today)}
                  weekStartsOn={1}
                  showOutsideDays={!twoMonths}
                  labels={DAY_LABELS}
                  modifiers={{ single }}
                  modifiersClassNames={{ single: "[&>button]:!rounded-xl" }}
                  classNames={{
                    ...RANGE_CLASSES,
                    months: "relative flex gap-6",
                  }}
                />

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t-2 border-line pt-3">
                  <p className="text-sm text-muted" aria-live="polite">
                    {!draft.from ? (
                      "Pick a start day"
                    ) : !draft.to ? (
                      <>
                        <span className="font-semibold text-ink">
                          {formatRange(draft.from, draft.from, today)}
                        </span>{" "}
                        · now pick an end day
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-ink">
                          {formatRange(draft.from, draft.to, today)}
                        </span>
                        {` · ${days} ${days === 1 ? "day" : "days"}`}
                      </>
                    )}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="press h-11 cursor-pointer rounded-xl px-4 font-semibold hover:bg-edge"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={apply}
                      disabled={!draft.from || draftPreset !== "custom"}
                      className="press h-11 cursor-pointer rounded-xl bg-accent px-5 font-bold text-on-accent disabled:cursor-default disabled:opacity-40"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
