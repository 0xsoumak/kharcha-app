import { Popover } from "@base-ui/react/popover";
import type { LocalDate } from "@kharcha/shared";
import dayjs from "dayjs";
import type { RefObject } from "react";
import { DayPicker, type ClassNames } from "react-day-picker";

/** LocalDate ("YYYY-MM-DD") ↔ Date at local midnight, via dayjs. */
export const toDate = (d: LocalDate) => dayjs(d).toDate(); // ISO date-only parses as local midnight
export const fromDate = (d: Date): LocalDate => dayjs(d).format("YYYY-MM-DD");
export const formatChipDate = (d: LocalDate) => dayjs(d).format("ddd, D MMM");

/** DayPicker's own stylesheet isn't loaded; every part is styled here with our tokens. */
/**
 * Day button names start with the visible number ("30 November 2026, Monday")
 * so voice control can target them and axe's label-in-name check passes.
 */
export const DAY_LABELS = {
  labelDayButton: (date: Date, m: { today?: boolean; selected?: boolean }) =>
    `${dayjs(date).format("D MMMM YYYY, dddd")}${m.today ? ", today" : ""}${m.selected ? ", selected" : ""}`,
};

export const CLASSES: Partial<ClassNames> = {
  root: "relative select-none",
  months: "relative",
  month: "flex flex-col gap-2",
  month_caption: "flex h-11 items-center pl-2 text-lg font-extrabold tracking-tight",
  nav: "absolute top-0 right-0 z-10 flex gap-1",
  button_previous:
    "press grid size-11 cursor-pointer place-items-center rounded-xl text-ink hover:bg-edge disabled:cursor-default disabled:opacity-25 disabled:hover:bg-transparent",
  button_next:
    "press grid size-11 cursor-pointer place-items-center rounded-xl text-ink hover:bg-edge disabled:cursor-default disabled:opacity-25 disabled:hover:bg-transparent",
  chevron: "size-4 fill-current",
  month_grid: "border-collapse",
  weekday: "h-8 w-11 p-0 font-mono text-[0.75rem] font-normal tracking-wider text-muted uppercase",
  day: "p-0.5 text-center",
  day_button:
    "grid size-10 cursor-pointer place-items-center rounded-xl font-semibold tabular-nums transition-colors hover:bg-edge",
  selected: "[&>button]:bg-accent [&>button]:text-on-accent [&>button]:hover:bg-accent",
  today: "[&>button]:underline [&>button]:decoration-2 [&>button]:underline-offset-4",
  outside: "[&>button]:text-muted/60",
  disabled:
    "[&>button]:cursor-not-allowed [&>button]:text-muted/30 [&>button]:hover:bg-transparent",
};

/**
 * Calendar in a popover, anchored to whatever opened it (the "Pick a date"
 * chip). Future days are disabled: entries record what already happened.
 */
export function DatePopover({
  open,
  onOpenChange,
  anchor,
  returnFocus,
  value,
  min,
  max,
  label = "Pick a date",
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: RefObject<HTMLElement | null>;
  returnFocus: RefObject<HTMLElement | null>;
  value: LocalDate;
  /** Earliest pickable day (e.g. a range's "to" can't be before its "from"). */
  min?: LocalDate;
  max: LocalDate;
  label?: string;
  onPick: (date: LocalDate) => void;
}) {
  const maxDate = toDate(max);
  const minDate = min ? toDate(min) : undefined;
  return (
    <Popover.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-[60]"
        >
          <Popover.Popup
            finalFocus={returnFocus}
            aria-label={label}
            className="origin-(--transform-origin) rounded-3xl border-2 border-edge bg-raised p-3 shadow-2xl transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none"
          >
            <DayPicker
              mode="single"
              required
              autoFocus
              selected={toDate(value)}
              defaultMonth={toDate(value)}
              onSelect={(d) => {
                onPick(fromDate(d));
                onOpenChange(false);
              }}
              disabled={minDate ? [{ after: maxDate }, { before: minDate }] : { after: maxDate }}
              startMonth={minDate}
              endMonth={maxDate}
              today={maxDate}
              weekStartsOn={1}
              showOutsideDays
              classNames={CLASSES}
              labels={DAY_LABELS}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
