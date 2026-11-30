import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  TX_TYPES,
  TX_TYPE_NOUNS,
  cycleFor,
  diffDays,
  formatDayMonth,
  formatLongDate,
  formatPaise,
  formatRelativeDay,
  shiftCycle,
  type Category,
  type LocalDate,
  type PaymentMethod,
  type Transaction,
  type TxType,
} from "@kharcha/shared";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useSearchParams } from "react-router";
import { useAddEntry } from "../components/AddEntry";
import { Amount } from "../components/Amount";
import {
  DateRangeField,
  isRangePreset,
  presetDates,
  type RangeValue,
} from "../components/DateRangeField";
import { Icon } from "../components/Icon";
import { SelectField } from "../components/SelectField";
import { useToast } from "../components/Toast";
import { TxRowButton, txTitle } from "../components/TxRow";
import { today as getToday } from "../lib/api";
import {
  useCategories,
  useDeleteTransaction,
  useFailToast,
  useMe,
  useRestoreTransaction,
  useTransactionList,
  type TransactionListFilters,
} from "../data/hooks";

export function meta() {
  return [{ title: "Activity · Kharcha" }];
}

/** "Amount" filter steps, in rupees. Kharcha is for the bigger spends, so these start at ₹1,000. */
const MIN_AMOUNTS = [1_000, 5_000, 10_000, 25_000, 50_000];

const isDate = (v: string | null): v is LocalDate => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isType = (v: string | null): v is TxType =>
  !!v && (TX_TYPES as readonly string[]).includes(v);
const isMethod = (v: string | null): v is PaymentMethod =>
  !!v && (PAYMENT_METHODS as readonly string[]).includes(v);

export default function Activity() {
  const me = useMe();
  const startDay = me.data?.settings.cycleStartDay ?? 7;
  const today = getToday();
  const current = cycleFor(today, startDay);
  const categories = useCategories();
  const byId = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c])),
    [categories.data],
  );

  /* ---- Filters live in the URL so Back and links keep them. ---- */
  const [params, setParams] = useSearchParams();
  // "When": a quick range (`when=3m`), or a custom `from`/`to`. Nothing set means this cycle.
  const fromParam = params.get("from");
  const toParam = params.get("to");
  const whenParam = params.get("when");
  const range: RangeValue =
    isDate(fromParam) && isDate(toParam)
      ? {
          preset: "custom",
          from: fromParam <= toParam ? fromParam : toParam,
          to: fromParam <= toParam ? toParam : fromParam,
        }
      : { preset: isRangePreset(whenParam) ? whenParam : "cycle" };
  const span = range.preset === "custom" ? range : presetDates(range.preset, today, startDay);
  const byCycle =
    range.preset === "all" || range.preset === "cycle" || range.preset === "last-cycle";
  const minRupees = Number(params.get("min"));
  const filters = {
    // Whole cycles go by cycle start; every other range is an explicit from/to.
    cycle:
      range.preset === "all"
        ? "all"
        : range.preset === "cycle"
          ? current.start
          : range.preset === "last-cycle"
            ? shiftCycle(current, -1, startDay).start
            : "custom",
    from: byCycle ? undefined : span?.from,
    to: byCycle ? undefined : span?.to,
    type: isType(params.get("type")) ? (params.get("type") as TxType) : undefined,
    categoryId: params.get("category") ?? undefined,
    method: isMethod(params.get("method")) ? (params.get("method") as PaymentMethod) : undefined,
    minPaise: Number.isSafeInteger(minRupees) && minRupees > 0 ? minRupees * 100 : undefined,
    q: params.get("q") ?? undefined,
  } satisfies TransactionListFilters;

  const setFilters = (patch: Record<string, string | null>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const setFilter = (key: string, value: string | null) => setFilters({ [key]: value });

  function changeRange(v: RangeValue) {
    if (v.preset === "custom") setFilters({ when: null, from: v.from, to: v.to });
    else setFilters({ when: v.preset === "cycle" ? null : v.preset, from: null, to: null });
  }

  const hasFilters = !!(
    filters.type ||
    filters.categoryId ||
    filters.method ||
    filters.minPaise ||
    filters.q ||
    range.preset !== "cycle"
  );
  const clearFilters = () => {
    setSearch("");
    setParams({}, { replace: true, preventScrollReset: true });
  };

  /* ---- Search: local state, debounced into the URL. "/" focuses it. ---- */
  const [search, setSearch] = useState(filters.q ?? "");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      if ((filters.q ?? "") !== search.trim()) setFilter("q", search.trim() || null);
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useSlashToSearch(searchRef);

  const list = useTransactionList(filters);
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const totals = list.data?.pages[0]?.totals;
  const groups = useMemo(() => groupByDay(items), [items]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Activity</h1>
      </header>

      {/* Search + filters */}
      <section
        aria-label="Search and filters"
        className="flex flex-col gap-4 rounded-[2rem] bg-surface p-4 sm:p-6"
      >
        <div className="relative">
          <label htmlFor="activity-search" className="sr-only">
            Search entries
          </label>
          <Icon
            name="search"
            size={22}
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
          />
          <input
            ref={searchRef}
            id="activity-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes or categories"
            aria-keyshortcuts="/"
            autoComplete="off"
            className="field-focus h-14 w-full rounded-2xl border-2 border-edge bg-bg pr-14 pl-13 text-lg placeholder:text-muted"
          />
          <span
            className="kbd pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          >
            /
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <DateRangeField
            label="When"
            value={range}
            onChange={changeRange}
            today={today}
            startDay={startDay}
            className="col-span-2 lg:col-span-1"
          />
          <SelectField
            label="Type"
            value={filters.type ?? ""}
            onChange={(v) => setFilter("type", v || null)}
            options={[
              { value: "", label: "All types" },
              ...TX_TYPES.map((t) => ({ value: t, label: TX_TYPE_NOUNS[t] })),
            ]}
          />
          <SelectField
            label="Category"
            value={filters.categoryId ?? ""}
            onChange={(v) => setFilter("category", v || null)}
            options={[
              { value: "", label: "All categories" },
              ...(
                [
                  ["expense", "Spending"],
                  ["income", "Income"],
                  ["investment", "Investing"],
                ] as const
              ).map(([kind, group]) => ({
                group,
                options: (categories.data ?? [])
                  .filter((c) => c.kind === kind)
                  .map((c) => ({ value: c.id, label: c.name, emoji: c.emoji })),
              })),
            ]}
          />
          <SelectField
            label="Paid with"
            value={filters.method ?? ""}
            onChange={(v) => setFilter("method", v || null)}
            options={[
              { value: "", label: "Any method" },
              ...PAYMENT_METHODS.map((m) => ({
                value: m,
                label: PAYMENT_METHOD_LABELS[m],
                emoji: PAYMENT_METHOD_EMOJI[m],
              })),
            ]}
          />
          <SelectField
            label="Amount"
            value={filters.minPaise ? String(filters.minPaise / 100) : ""}
            onChange={(v) => setFilter("min", v || null)}
            options={[
              { value: "", label: "Any amount" },
              ...MIN_AMOUNTS.map((r) => ({
                value: String(r),
                label: `${formatPaise(r * 100, { round: true })} or more`,
              })),
            ]}
          />
        </div>

        <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
          {/* Announced politely when filters change the result. */}
          <p role="status" className="text-muted">
            {totals ? (
              <>
                <span className="font-semibold text-ink">
                  {totals.count} {totals.count === 1 ? "entry" : "entries"}
                </span>
                {" · Spent "}
                <Amount paise={totals.spentPaise} round className="font-semibold text-ink" />
                {totals.incomePaise > 0 && (
                  <>
                    {" · In "}
                    <Amount paise={totals.incomePaise} round className="font-semibold text-ink" />
                  </>
                )}
                {totals.investedPaise > 0 && (
                  <>
                    {" · Invested "}
                    <Amount paise={totals.investedPaise} round className="font-semibold text-ink" />
                  </>
                )}
              </>
            ) : (
              "Loading…"
            )}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="press flex h-11 items-center gap-2 rounded-xl px-3 font-semibold text-accent hover:bg-raised"
            >
              <Icon name="x" size={18} />
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* Results */}
      {list.isError ? (
        <div role="alert" className="flex flex-col items-start gap-4 rounded-[2rem] bg-surface p-8">
          <p className="flex items-center gap-2 text-xl font-bold text-over">
            <Icon name="alert" size={24} />
            Couldn’t load entries
          </p>
          <button
            type="button"
            onClick={() => void list.refetch()}
            className="press h-12 rounded-2xl bg-accent px-6 font-bold text-on-accent"
          >
            Try again
          </button>
        </div>
      ) : list.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading entries">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyResults filtered={hasFilters} onClear={clearFilters} />
      ) : (
        <div
          className={`flex flex-col gap-6 transition-opacity ${list.isPlaceholderData ? "opacity-60" : ""}`}
        >
          {groups.map((g) => (
            <DayGroup key={g.date} date={g.date} items={g.items} today={today} byId={byId} />
          ))}

          {list.hasNextPage && (
            <button
              type="button"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
              className="press mx-auto h-14 rounded-2xl border-2 border-edge px-8 font-semibold hover:border-ink disabled:opacity-60"
            >
              {list.isFetchingNextPage
                ? "Loading…"
                : `Load more (${(totals?.count ?? 0) - items.length} left)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DayGroup({
  date,
  items,
  today,
  byId,
}: {
  date: LocalDate;
  items: Transaction[];
  today: LocalDate;
  byId: Map<string, Category>;
}) {
  const spent = items.reduce((s, t) => s + (t.type === "expense" ? t.amountPaise : 0), 0);
  const headingId = `day-${date}`;
  return (
    <section aria-labelledby={headingId}>
      <div className="sticky top-[66px] z-10 -mx-1 flex items-baseline justify-between gap-4 bg-bg/95 px-1 py-2 backdrop-blur lg:top-0">
        <h2
          id={headingId}
          className="font-mono text-sm font-semibold tracking-wider text-muted uppercase"
        >
          <span className="text-ink">{formatRelativeDay(date, today)}</span>
          {diffDays(date, today) <= 1 && <span> · {formatDayMonth(date)}</span>}
          <span className="sr-only">, {formatLongDate(date)}</span>
        </h2>
        {spent !== 0 && (
          <p className="font-mono text-sm text-muted">
            <span className="sr-only">Spent </span>
            <Amount paise={spent} round />
          </p>
        )}
      </div>
      <ul className="mt-1 flex flex-col gap-1 rounded-3xl bg-surface p-2">
        {items.map((t) => (
          <ActivityRow
            key={t.id}
            t={t}
            category={t.categoryId ? byId.get(t.categoryId) : undefined}
            today={today}
          />
        ))}
      </ul>
    </section>
  );
}

function ActivityRow({
  t,
  category,
  today,
}: {
  t: Transaction;
  category?: Category;
  today: LocalDate;
}) {
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const toast = useToast();
  const failToast = useFailToast("Couldn’t delete that. Try again.");
  const title = txTitle(t, category);

  return (
    <li className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        <TxRowButton t={t} category={category} today={today} showDate={false} />
      </div>
      <button
        type="button"
        onClick={() => {
          remove.mutate(t.id, { onError: failToast });
          toast({
            message: `Deleted “${title}”`,
            action: { label: "Undo", onAction: () => restore.mutate(t.id, { onError: failToast }) },
          });
        }}
        aria-label={`Delete ${title}`}
        className="press grid size-12 shrink-0 place-items-center rounded-2xl text-muted hover:bg-raised hover:text-over"
      >
        <Icon name="trash" size={20} />
      </button>
    </li>
  );
}

function EmptyResults({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  const { open } = useAddEntry();
  return (
    <div className="flex flex-col items-start gap-4 rounded-[2rem] border-2 border-dashed border-edge p-8">
      <p className="text-2xl font-extrabold tracking-tight">
        {filtered ? "Nothing matches" : "No entries yet"}
      </p>
      <p className="text-muted">
        {filtered
          ? "Try a different search, or clear the filters."
          : "Add your first expense to see it here."}
      </p>
      {filtered ? (
        <button
          type="button"
          onClick={onClear}
          className="press h-12 rounded-2xl border-2 border-edge px-5 font-semibold hover:border-ink"
        >
          Clear filters
        </button>
      ) : (
        <button
          type="button"
          onClick={() => open()}
          className="press h-12 rounded-2xl bg-accent px-6 font-bold text-on-accent"
        >
          Add entry
        </button>
      )}
    </div>
  );
}

function groupByDay(items: Transaction[]) {
  const groups: { date: LocalDate; items: Transaction[] }[] = [];
  for (const t of items) {
    const last = groups[groups.length - 1];
    if (last && last.date === t.occurredOn) last.items.push(t);
    else groups.push({ date: t.occurredOn, items: [t] });
  }
  return groups;
}

/** "/" jumps to search unless the user is typing somewhere. */
function useSlashToSearch(ref: RefObject<HTMLInputElement | null>) {
  const { isOpen } = useAddEntry();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isOpen) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      ref.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ref, isOpen]);
}
