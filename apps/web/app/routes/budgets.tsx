import {
  cycleFor,
  formatDayMonth,
  formatPaise,
  parseRupeesToPaise,
  type LimitStatus,
  DEFAULT_CYCLE_START_DAY,
} from "@kharcha/shared";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Amount } from "../components/Amount";
import { CategoryEmoji } from "../components/CategoryEmoji";
import { Icon } from "../components/Icon";
import { LoadError } from "../components/LoadError";
import { Meter } from "../components/Meter";
import { useToast } from "../components/Toast";
import type { BudgetRow } from "@kharcha/shared";
import { errorMessage, today as getToday } from "../lib/api";
import { useBudgets, useMe, useSetBudget } from "../data/hooks";
import { usePrefs } from "../lib/prefs";

export function meta() {
  return [{ title: "Budgets · Kharcha" }];
}

export default function Budgets() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Budgets</h1>
        <Link
          to="/settings/categories"
          className="press group flex h-12 items-center gap-2 rounded-2xl border-2 border-edge px-4 font-semibold hover:border-ink"
        >
          Manage categories
          <Icon
            name="arrowRight"
            size={18}
            className="transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      </header>
      <LimitsPanel />
    </div>
  );
}

/* ================================================================== */
/* Limits                                                              */
/* ================================================================== */

function LimitsPanel() {
  const me = useMe();
  const cycle = cycleFor(getToday(), me.data?.settings.cycleStartDay ?? DEFAULT_CYCLE_START_DAY);
  const view = useBudgets(cycle.start);

  if (view.isError)
    return <LoadError title="Couldn’t load budgets" onRetry={() => void view.refetch()} />;
  if (!view.data)
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading budgets">
        <div className="h-56 animate-pulse rounded-[2rem] bg-surface" />
        <div className="h-96 animate-pulse rounded-[2rem] bg-surface" />
      </div>
    );

  const v = view.data;
  const unallocated = v.capPaise != null ? v.capPaise - v.allocatedPaise : null;
  const limited = v.rows.filter((r) => r.limitPaise != null);
  // Unbudgeted categories: the ones with spending first, so a limit is easy to add where it matters.
  const unlimited = v.rows
    .filter((r) => r.limitPaise == null)
    .sort((a, b) => b.spentPaise - a.spentPaise);

  return (
    <div className="flex flex-col gap-6">
      {/* Overall cap */}
      <section aria-labelledby="cap-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
        <EditableLimit
          categoryId={null}
          name="overall cap"
          limitPaise={v.capPaise}
          spentPaise={v.spentPaise}
          status={v.capStatus}
          header={
            <div>
              <h2 id="cap-h" className="label">
                Overall cap
              </h2>
              <p className="mt-2 text-5xl leading-none font-extrabold tracking-tighter sm:text-6xl">
                {v.capPaise != null ? (
                  <Amount paise={v.capPaise} />
                ) : (
                  <span className="text-muted">None</span>
                )}
              </p>
              <p className="mt-3 text-muted">
                <Amount paise={v.spentPaise} round className="font-semibold text-ink" /> spent this
                cycle
              </p>
            </div>
          }
          large
        />

        {unallocated != null && v.allocatedPaise > 0 && (
          <p
            className={`mt-6 flex items-start gap-2 rounded-2xl bg-raised px-4 py-3 ${
              unallocated < 0 ? "text-near" : "text-muted"
            }`}
          >
            <Icon
              name={unallocated < 0 ? "alert" : "target"}
              size={20}
              className="mt-0.5 shrink-0"
            />
            <span>
              Category limits add up to{" "}
              <Amount paise={v.allocatedPaise} round className="font-semibold" />
              {unallocated >= 0 ? (
                <>
                  {" — "}
                  <Amount paise={unallocated} round className="font-semibold text-ink" /> of your
                  cap is unassigned.
                </>
              ) : (
                <>
                  {" — "}
                  <Amount paise={-unallocated} round className="font-semibold" /> more than your
                  cap.
                </>
              )}
            </span>
          </p>
        )}
      </section>

      {/* Per category */}
      <section aria-labelledby="cat-limits-h" className="rounded-[2rem] bg-surface p-6 sm:p-8">
        <h2 id="cat-limits-h" className="text-2xl font-extrabold tracking-tight">
          Category limits
        </h2>
        <p className="mt-1 text-muted">
          Soft limits — you’ll see a warning near and over, nothing is blocked.
        </p>
        {limited.length > 0 ? (
          <ul className="mt-4 flex flex-col">
            {limited.map((r) => (
              <CategoryLimitRow key={r.category.id} row={r} />
            ))}
          </ul>
        ) : (
          <p className="mt-6 rounded-2xl bg-raised px-4 py-3 text-muted">
            No category limits yet. Pick a category below and set one.
          </p>
        )}
        {unlimited.length > 0 && <Unlimited rows={unlimited} startOpen={limited.length === 0} />}
      </section>

      <p className="flex items-start gap-2 text-sm text-muted">
        <Icon name="calendar" size={18} className="mt-0.5 shrink-0" />
        Changes apply from this cycle ({formatDayMonth(cycle.start)} – {formatDayMonth(cycle.end)})
        onward. Past cycles keep the limits they had.
      </p>
    </div>
  );
}

/** Categories without a limit, folded away so the budgeted ones read first. */
function Unlimited({ rows, startOpen }: { rows: BudgetRow[]; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const listId = useId();
  const spent = rows.reduce((sum, r) => sum + r.spentPaise, 0);
  return (
    <div className="mt-6 border-t-2 border-line pt-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="press -mx-3 flex min-h-12 w-[calc(100%+1.5rem)] items-center justify-between gap-4 rounded-2xl px-3 text-left hover:bg-raised"
      >
        <span>
          <span className="block text-lg font-semibold">No limit ({rows.length})</span>
          <span className="block text-sm text-muted">
            {spent > 0 ? (
              <>
                <Amount paise={spent} round /> spent across these this cycle
              </>
            ) : (
              "Nothing spent in these this cycle"
            )}
          </span>
        </span>
        <Icon
          name="chevronRight"
          size={22}
          className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <ul id={listId} className="mt-2 flex flex-col">
          {rows.map((r) => (
            <CategoryLimitRow key={r.category.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CategoryLimitRow({ row }: { row: BudgetRow }) {
  return (
    <li className="border-b-2 border-line py-5 first:pt-2 last:border-b-0 last:pb-0">
      <EditableLimit
        categoryId={row.category.id}
        name={row.category.name}
        limitPaise={row.limitPaise}
        spentPaise={row.spentPaise}
        status={row.status}
        header={
          <div className="flex min-w-0 items-center gap-3">
            <CategoryEmoji emoji={row.category.emoji} />
            <div className="min-w-0">
              <p className="flex items-center gap-2">
                <span className="truncate text-lg font-semibold">{row.category.name}</span>
                {row.category.nature === "fixed" && <FixedTag />}
              </p>
              <p className="text-sm text-muted">
                <Amount paise={row.spentPaise} round /> spent
                {row.limitPaise != null && (
                  <>
                    {" of "}
                    <Amount paise={row.limitPaise} round className="font-semibold text-ink" />
                  </>
                )}
              </p>
            </div>
          </div>
        }
      />
    </li>
  );
}

/** Shows a limit with an Edit button; swaps to an inline editor in place. */
function EditableLimit({
  categoryId,
  name,
  limitPaise,
  spentPaise,
  status,
  header,
  large = false,
}: {
  categoryId: string | null;
  name: string;
  limitPaise: number | null;
  spentPaise: number;
  status: LimitStatus;
  header: ReactNode;
  large?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const { hideAmounts } = usePrefs();

  // Return focus to the Edit button after the editor closes.
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const hasLimit = limitPaise != null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {header}
        {!editing && (
          <button
            ref={editButton}
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`${hasLimit ? "Edit" : "Set"} limit for ${name}`}
            className={`press flex h-12 shrink-0 items-center gap-2 rounded-2xl px-4 font-semibold ${
              hasLimit
                ? "bg-raised hover:bg-line"
                : "border-2 border-dashed border-edge text-muted hover:border-ink hover:text-ink"
            }`}
          >
            <Icon name={hasLimit ? "pencil" : "plus"} size={18} />
            {hasLimit ? "Edit" : "Set limit"}
          </button>
        )}
      </div>

      {editing ? (
        <LimitEditor
          categoryId={categoryId}
          name={name}
          initialPaise={limitPaise}
          onClose={() => setEditing(false)}
        />
      ) : (
        hasLimit && (
          <div className="flex flex-col gap-2">
            <Meter
              size={large ? "lg" : "sm"}
              ratio={limitPaise ? spentPaise / limitPaise : 0}
              status={status}
              label={
                hideAmounts
                  ? `${name} limit`
                  : `${name}: ${formatPaise(spentPaise, { round: true })} of ${formatPaise(limitPaise)}`
              }
            />
            <LimitStatusText status={status} spent={spentPaise} limit={limitPaise} />
          </div>
        )
      )}
    </div>
  );
}

function LimitStatusText({
  status,
  spent,
  limit,
}: {
  status: LimitStatus;
  spent: number;
  limit: number;
}) {
  const pct = Math.round((spent / limit) * 100);
  if (status === "over")
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-over">
        <Icon name="over" size={16} strokeWidth={2.6} />
        <span>
          Over by <Amount paise={spent - limit} round />
        </span>
      </p>
    );
  if (status === "near")
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-near">
        <Icon name="alert" size={16} strokeWidth={2.6} />
        {pct}% used
      </p>
    );
  return <p className="text-sm text-muted">{pct}% used</p>;
}

function LimitEditor({
  categoryId,
  name,
  initialPaise,
  onClose,
}: {
  categoryId: string | null;
  name: string;
  initialPaise: number | null;
  onClose: () => void;
}) {
  const [text, setText] = useState(
    initialPaise != null ? String(Math.round(initialPaise / 100)) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const setBudget = useSetBudget();
  const toast = useToast();
  const ids = { input: useId(), err: useId() };

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    const paise = parseRupeesToPaise(text);
    if (!paise) {
      setError("Enter a limit above zero, like 5000.");
      inputRef.current?.focus();
      return;
    }
    try {
      await setBudget.mutateAsync({ categoryId, amountPaise: paise });
      toast({ message: `Limit for ${name} set to ${formatPaise(paise)}` });
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Couldn’t save. Try again."));
    }
  }

  async function remove() {
    try {
      await setBudget.mutateAsync({ categoryId, amountPaise: null });
      toast({ message: `Limit for ${name} removed` });
      onClose();
    } catch {
      setError("Couldn’t remove the limit. Try again.");
    }
  }

  return (
    <form
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="flex flex-col gap-3 rounded-2xl bg-raised p-4"
      noValidate
    >
      <label htmlFor={ids.input} className="label">
        Limit for {name}
      </label>
      <div className="flex flex-wrap gap-3">
        <div
          className={`flex h-14 min-w-40 flex-1 items-center gap-2 rounded-2xl border-2 bg-bg px-4 focus-within:border-accent ${
            error ? "border-over" : "border-edge"
          }`}
        >
          <span aria-hidden="true" className="text-2xl font-bold text-muted">
            ₹
          </span>
          <input
            ref={inputRef}
            id={ids.input}
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ids.err : undefined}
            className="tabular w-full min-w-0 bg-transparent text-2xl font-bold outline-none focus-visible:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={setBudget.isPending}
          className="press h-14 rounded-2xl bg-accent px-6 font-bold text-on-accent disabled:opacity-70"
        >
          {setBudget.isPending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="press h-14 rounded-2xl border-2 border-edge px-5 font-semibold hover:border-ink"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p id={ids.err} className="flex items-center gap-2 font-medium text-over">
          <Icon name="alert" size={18} className="shrink-0" />
          {error}
        </p>
      )}
      {initialPaise != null && (
        <button
          type="button"
          onClick={() => void remove()}
          disabled={setBudget.isPending}
          className="press flex h-11 w-fit items-center gap-2 rounded-xl px-2 font-semibold text-over hover:bg-bg"
        >
          <Icon name="trash" size={18} />
          Remove limit
        </button>
      )}
    </form>
  );
}

function FixedTag() {
  return (
    <span className="rounded-md bg-raised px-1.5 py-0.5 font-mono text-[0.75rem] font-semibold tracking-wider text-muted">
      FIXED
    </span>
  );
}
