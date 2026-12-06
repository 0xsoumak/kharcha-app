import { Dialog } from "@base-ui/react/dialog";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  TX_TYPES,
  TX_TYPE_LABELS,
  TX_TYPE_NOUNS,
  addDays,
  categoryKindFor,
  formatPaise,
  parseRupeesToPaise,
  type ParsedEntry,
  type LocalDate,
  type PaymentMethod,
  type Transaction,
  type TxType,
} from "@kharcha/shared";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  use,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { DatePopover, formatChipDate } from "./DatePopover";
import { errorMessage, today as getToday } from "../lib/api";
import {
  useCategories,
  useCreateTransaction,
  useDeleteTransaction,
  useFailToast,
  useParseEntry,
  useRecentTransactions,
  useRestoreTransaction,
  useUpdateTransaction,
} from "../data/hooks";
import { usePrefs, type EntryMode } from "../lib/prefs";
import { Icon } from "./Icon";
import { SelectField } from "./SelectField";
import { useToast } from "./Toast";

/* ------------------------------------------------------------------ */
/* Context: lets any button (or the N shortcut) open the dialog.       */
/* ------------------------------------------------------------------ */

interface AddEntryContextValue {
  /** Open empty, or pass an entry to edit it. */
  open: (editing?: Transaction) => void;
  isOpen: boolean;
}

const AddEntryContext = createContext<AddEntryContextValue | null>(null);

export function AddEntryProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const open = useCallback((tx?: Transaction) => {
    setEditing(tx ?? null);
    setOpen(true);
  }, []);
  const value = useMemo(() => ({ open, isOpen }), [open, isOpen]);
  return (
    <AddEntryContext value={value}>
      {children}
      <AddEntryDialog open={isOpen} editing={editing} onOpenChange={setOpen} />
    </AddEntryContext>
  );
}

export function useAddEntry() {
  const ctx = use(AddEntryContext);
  if (!ctx) throw new Error("useAddEntry must be used inside <AddEntryProvider>");
  return ctx;
}

/* ------------------------------------------------------------------ */
/* The big Add button                                                  */
/* ------------------------------------------------------------------ */

export function AddButton({ className = "" }: { className?: string }) {
  const { open } = useAddEntry();
  return (
    <button
      type="button"
      onClick={() => open()}
      aria-keyshortcuts="N"
      className={`press group inline-flex h-14 items-center justify-center gap-3 rounded-2xl bg-accent px-5 font-mono text-base font-bold tracking-widest text-on-accent hover:brightness-105 ${className}`}
    >
      <Icon
        name="plus"
        size={22}
        strokeWidth={2.8}
        className="transition-transform duration-300 ease-(--ease-spring) group-hover:rotate-90"
      />
      ADD
      <span className="kbd" aria-hidden="true">
        N
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog                                                              */
/* ------------------------------------------------------------------ */

type DateChoice = "today" | "yesterday" | "pick";

interface FormState {
  type: TxType;
  amount: string;
  categoryId: string | null;
  method: PaymentMethod;
  dateChoice: DateChoice;
  pickedDate: LocalDate;
  note: string;
}

const amountText = (paise: number) => {
  const abs = Math.abs(paise);
  return abs % 100 === 0 ? String(abs / 100) : (abs / 100).toFixed(2);
};
const dateChoiceFor = (date: LocalDate, t: LocalDate): DateChoice =>
  date === t ? "today" : date === addDays(t, -1) ? "yesterday" : "pick";

/** Tap-to-try prompts for "Describe it": one per entry type. */
const EXAMPLES = [
  "450 swiggy dinner, upi",
  "petrol 2000 yesterday, card",
  "got salary 85k",
  "10k SIP in mutual funds",
];

function initialForm(method: PaymentMethod, tx: Transaction | null): FormState {
  const t = getToday();
  if (tx) {
    return {
      type: tx.type,
      amount: amountText(tx.amountPaise),
      categoryId: tx.categoryId,
      method: tx.paymentMethod,
      dateChoice: dateChoiceFor(tx.occurredOn, t),
      pickedDate: tx.occurredOn,
      note: tx.note,
    };
  }
  return {
    type: "expense",
    amount: "",
    categoryId: null,
    method,
    dateChoice: "today",
    pickedDate: t,
    note: "",
  };
}

function AddEntryDialog({
  open,
  editing,
  onOpenChange,
}: {
  open: boolean;
  editing: Transaction | null;
  onOpenChange: (o: boolean) => void;
}) {
  const [lastMethod, setLastMethod] = useState<PaymentMethod>("upi");
  const [form, setForm] = useState<FormState>(() => initialForm(lastMethod, editing));
  const [errors, setErrors] = useState<{ amount?: string; category?: string; submit?: string }>({});
  const amountRef = useRef<HTMLInputElement>(null);
  const describeRef = useRef<HTMLTextAreaElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const ids = {
    amountErr: useId(),
    catErr: useId(),
    submitErr: useId(),
    date: useId(),
    note: useId(),
    describe: useId(),
    describeHint: useId(),
    describeErr: useId(),
  };

  const [pickerOpen, setPickerOpen] = useState(false);
  const pickChipRef = useRef<HTMLLabelElement>(null);
  const pickInputRef = useRef<HTMLInputElement>(null);

  // "Describe it": free text → parse → the normal form, pre-filled, for review.
  const { entryMode, setPrefs } = usePrefs();
  const parse = useParseEntry();
  const [view, setView] = useState<"form" | "describe">("form");
  const [text, setText] = useState("");
  const [describeError, setDescribeError] = useState<string | null>(null);
  /** The sentence the form was filled from, while the user reviews it. */
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
  /** Whether that fill came from the AI (saved as the entry's source). */
  const [filledByAi, setFilledByAi] = useState(false);

  // Pick the view during render (not in an effect) so initial focus lands in it.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setView(!editing && entryMode === "describe" ? "describe" : "form");
      setText("");
      setDescribeError(null);
      setFilledFrom(null);
    }
  }

  const categories = useCategories();
  // How often each category was used lately, so the usual ones come first.
  const recent = useRecentTransactions(100);
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of recent.data ?? [])
      if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
    return counts;
  }, [recent.data]);
  const [allCategories, setAllCategories] = useState(false);
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const toast = useToast();
  const failToast = useFailToast();
  const saving = create.isPending || update.isPending;

  // Fresh form each time the dialog opens (or switches entry); keep the last
  // payment method. Reset during render, not in an effect, so there's no flash
  // of the previous form.
  const openKey = open ? (editing?.id ?? "new") : null;
  const [seenKey, setSeenKey] = useState(openKey);
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (openKey) {
      setForm(initialForm(lastMethod, editing));
      setErrors({});
      setAllCategories(false);
    }
  }

  function deleteEditing() {
    if (!editing) return;
    remove.mutate(editing.id, { onError: failToast });
    onOpenChange(false);
    toast({
      message: "Entry deleted",
      action: { label: "Undo", onAction: () => restore.mutate(editing.id, { onError: failToast }) },
    });
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const kind = categoryKindFor(form.type);
  const visibleCategories = (categories.data ?? []).filter((c) => c.kind === kind);
  const chips = rankCategoryChips(visibleCategories, usage, allCategories, form.categoryId);
  const paise = parseRupeesToPaise(form.amount);
  const today = getToday();
  const occurredOn =
    form.dateChoice === "today"
      ? today
      : form.dateChoice === "yesterday"
        ? addDays(today, -1)
        : form.pickedDate;

  const focusSoon = (el: () => HTMLElement | null | undefined) =>
    requestAnimationFrame(() => el()?.focus());

  function changeMode(mode: EntryMode) {
    setPrefs({ entryMode: mode });
    setFilledFrom(null);
    setView(mode === "describe" ? "describe" : "form");
    focusSoon(() => (mode === "describe" ? describeRef.current : amountRef.current));
  }

  async function fill() {
    const raw = text.trim();
    if (!raw) {
      setDescribeError("Type something first, like “450 lunch, upi”.");
      return describeRef.current?.focus();
    }
    setDescribeError(null);
    let d: ParsedEntry;
    try {
      d = await parse.mutateAsync(raw);
    } catch (e) {
      setDescribeError(errorMessage(e, "Couldn’t read that. Try again, or switch to Manual."));
      return;
    }
    const categoryId = draftCategory(d);
    if (!d.amountPaise || !categoryId) return applyDraft(d, raw);

    // It found everything: add it straight away. Undo is on the toast.
    try {
      const tx = await create.mutateAsync({
        type: d.type ?? "expense",
        amountPaise: d.amountPaise,
        categoryId,
        paymentMethod: d.paymentMethod ?? form.method,
        note: d.note.trim(),
        occurredOn: d.occurredOn ?? getToday(),
        source: d.source === "ai" ? "ai" : "manual",
        rawInput: raw,
      });
      setLastMethod(tx.paymentMethod);
      announceAdded(tx);
      onOpenChange(false);
    } catch (e) {
      // Not saved: show it in the form, everything kept, with "Save" to retry.
      applyDraft(d, raw);
      setErrors((er) => ({
        ...er,
        submit: errorMessage(e, "Couldn’t save. Check your connection and try again."),
      }));
    }
  }

  /** The draft's category, if it exists and suits the draft's type. */
  function draftCategory(d: ParsedEntry) {
    const kind = categoryKindFor(d.type ?? "expense");
    return d.categoryId &&
      (categories.data ?? []).some((c) => c.id === d.categoryId && c.kind === kind)
      ? d.categoryId
      : null;
  }

  function announceAdded(tx: Transaction) {
    const where = (categories.data ?? []).find((c) => c.id === tx.categoryId)?.name ?? "entry";
    toast({
      message: `${TX_TYPE_NOUNS[tx.type]} of ${formatPaise(tx.amountPaise)} added to ${where}`,
      action: { label: "Undo", onAction: () => remove.mutate(tx.id, { onError: failToast }) },
    });
  }

  /** Something was missing: fill the form with what it found, for review. */
  function applyDraft(d: ParsedEntry, raw: string) {
    const type = d.type ?? "expense";
    const cat = draftCategory(d);
    const t = getToday();
    setForm((f) => ({
      ...f,
      type,
      amount: d.amountPaise ? amountText(d.amountPaise) : "",
      categoryId: cat,
      method: d.paymentMethod ?? f.method,
      dateChoice: d.occurredOn ? dateChoiceFor(d.occurredOn, t) : "today",
      pickedDate: d.occurredOn ?? t,
      note: d.note,
    }));
    // Never guess: anything it couldn't find is left empty and flagged.
    const next: typeof errors = {};
    if (!d.amountPaise) next.amount = "Couldn’t find an amount. Type it here.";
    if (!cat)
      next.category =
        type === "investment"
          ? "Couldn’t tell where. Pick one."
          : "Couldn’t tell the category. Pick one.";
    setErrors(next);
    setFilledFrom(raw);
    setFilledByAi(d.source === "ai");
    setView("form");
    focusSoon(() =>
      next.amount
        ? amountRef.current
        : next.category
          ? document.querySelector<HTMLElement>(`[name="category"]`)
          : saveRef.current,
    );
  }

  function changeType(type: TxType) {
    setForm((f) => ({ ...f, type, categoryId: null }));
    setErrors((e) => ({ ...e, category: undefined }));
    setAllCategories(false);
  }

  async function submit(addAnother: boolean) {
    const next: typeof errors = {};
    if (!paise) next.amount = "Enter an amount, like 250 or 99.50.";
    if (!form.categoryId)
      next.category = form.type === "investment" ? "Pick where it’s invested." : "Pick a category.";
    setErrors(next);
    if (next.amount) return amountRef.current?.focus();
    if (next.category) return document.getElementById(`cat-${chips.shown[0]?.id}`)?.focus();

    const input = {
      type: form.type,
      amountPaise: paise!,
      categoryId: form.categoryId!, // checked above
      paymentMethod: form.method,
      note: form.note.trim(),
      occurredOn,
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, patch: input });
        toast({ message: "Entry updated" });
        onOpenChange(false);
        return;
      }
      const tx = await create.mutateAsync({
        ...input,
        ...(filledFrom && { source: filledByAi ? "ai" : "manual", rawInput: filledFrom }),
      });
      setLastMethod(form.method);
      announceAdded(tx);
      if (addAnother && filledFrom) {
        // Came from "Describe it": go back to the text box for the next one.
        setFilledFrom(null);
        setText("");
        setView("describe");
        focusSoon(() => describeRef.current);
      } else if (addAnother) {
        setForm((f) => ({ ...f, amount: "", note: "" }));
        amountRef.current?.focus();
      } else {
        onOpenChange(false);
      }
    } catch (e) {
      setErrors({
        submit: errorMessage(
          e,
          "Couldn’t save. Check your connection and try again — your entry is still here.",
        ),
      });
    }
  }

  const saveLabel = editing ? "Save changes" : paise ? `Save ${formatPaise(paise)}` : "Save";

  function setAmount(amount: string) {
    set("amount", amount);
    if (errors.amount) setErrors((er) => ({ ...er, amount: undefined }));
  }

  /**
   * Digits typed anywhere in the form go into the amount, so you can pick a
   * category first and then just type the number. Text fields, dropdowns and
   * pop-ups (the date picker) keep their keys.
   */
  function typeIntoAmount(e: KeyboardEvent<HTMLDivElement>) {
    if (view !== "form" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLElement;
    // React bubbles events out of portals too; only keys from inside this sheet count.
    if (el === amountRef.current || !e.currentTarget.contains(el)) return;
    const textual =
      el.isContentEditable ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT" ||
      (el.tagName === "INPUT" && !["radio", "checkbox"].includes((el as HTMLInputElement).type));
    if (textual || el.closest('[role="combobox"],[role="listbox"],[role="menu"]')) return;
    const next = applyAmountKey(form.amount, e.key);
    if (next == null) return;
    e.preventDefault();
    setAmount(next);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          initialFocus={view === "describe" ? describeRef : amountRef}
          onKeyDown={typeIntoAmount}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[100dvh] flex-col rounded-t-[2rem] border-t-2 border-line bg-surface shadow-2xl transition-[transform,opacity] duration-300 ease-(--ease-out-quint) data-[ending-style]:translate-y-8 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-full md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[calc(100dvh-4rem)] md:w-[min(36rem,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[2rem] md:border-2 md:data-[ending-style]:translate-y-[-48%] md:data-[starting-style]:translate-y-[-46%] md:data-[starting-style]:opacity-0"
        >
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void (view === "describe" ? fill() : submit(false));
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {/* Header: title and close, then the Manual / AI tabs */}
            <div className="flex items-center gap-3 px-5 pt-5">
              <Dialog.Title className="mr-auto text-xl font-extrabold tracking-tight">
                {editing ? "Edit entry" : "New entry"}
              </Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className="press grid size-11 shrink-0 place-items-center rounded-xl bg-raised hover:bg-line"
              >
                <Icon name="x" size={20} />
              </Dialog.Close>
            </div>
            {!editing && (
              <div className="px-5 pt-4">
                <ModeSwitch
                  value={filledFrom || view === "describe" ? "describe" : "manual"}
                  onChange={changeMode}
                />
              </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pt-4 pb-5">
              {view === "describe" ? (
                <>
                  <div>
                    <label htmlFor={ids.describe} className="label">
                      Describe it
                    </label>
                    <textarea
                      ref={describeRef}
                      id={ids.describe}
                      rows={3}
                      value={text}
                      onChange={(e) => {
                        setText(e.target.value);
                        if (describeError) setDescribeError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        }
                      }}
                      enterKeyHint="go"
                      autoComplete="off"
                      placeholder="e.g. 450 swiggy dinner, upi"
                      maxLength={300}
                      aria-invalid={describeError ? true : undefined}
                      aria-describedby={`${ids.describeHint}${describeError ? ` ${ids.describeErr}` : ""}`}
                      className={`field-focus mt-2 w-full resize-none rounded-2xl border-2 bg-bg px-5 py-4 text-xl font-semibold placeholder:font-normal placeholder:text-muted ${
                        describeError ? "border-over" : "border-edge"
                      }`}
                    />
                    <p id={ids.describeHint} className="mt-2 text-sm text-muted">
                      Say the amount and what it was for. Add how you paid or when, if you like.
                      It’s added straight away; if anything’s unclear, you’ll pick it first.
                    </p>
                    {describeError && <FieldError id={ids.describeErr}>{describeError}</FieldError>}
                  </div>

                  <div>
                    <p className="label">Try one</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {EXAMPLES.map((ex) => (
                        <li key={ex}>
                          <button
                            type="button"
                            onClick={() => {
                              setText(ex);
                              setDescribeError(null);
                              describeRef.current?.focus();
                            }}
                            className="press h-11 rounded-2xl border-2 border-dashed border-edge px-4 font-medium text-muted hover:border-ink hover:text-ink"
                          >
                            {ex}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <>
                  {filledFrom && (
                    <div
                      role="status"
                      className="-mt-2 flex items-center gap-3 rounded-2xl border-2 border-accent/30 bg-accent/10 py-2.5 pr-2.5 pl-4"
                    >
                      <Icon name="sparkle" size={20} className="shrink-0 text-accent" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">Check the details, then save</p>
                        <p className="truncate text-sm text-muted">From “{filledFrom}”</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setView("describe");
                          focusSoon(() => describeRef.current);
                        }}
                        className="press h-11 shrink-0 rounded-xl px-3 font-semibold text-accent hover:bg-accent/15"
                      >
                        Edit text
                      </button>
                    </div>
                  )}

                  {/* Type */}
                  <TypeSwitch value={form.type} onChange={changeType} />

                  {/* Amount */}
                  <div>
                    <label htmlFor="amount" className="sr-only">
                      Amount
                    </label>
                    <div
                      className={`flex items-center gap-2 rounded-2xl border-2 bg-bg px-4 transition-colors focus-within:border-accent ${
                        errors.amount ? "border-over" : "border-edge"
                      }`}
                    >
                      <span aria-hidden="true" className="text-3xl font-bold text-muted">
                        ₹
                      </span>
                      <AmountInput
                        ref={amountRef}
                        value={form.amount}
                        onChange={setAmount}
                        invalid={!!errors.amount}
                        describedBy={errors.amount ? ids.amountErr : undefined}
                      />
                    </div>
                    {errors.amount && <FieldError id={ids.amountErr}>{errors.amount}</FieldError>}
                  </div>

                  {/* Category */}
                  <ChipGroup
                    legend={form.type === "investment" ? "Where" : "Category"}
                    errorId={errors.category ? ids.catErr : undefined}
                  >
                    {categories.isPending && <p className="text-muted">Loading categories…</p>}
                    {chips.shown.map((c) => (
                      <Chip
                        key={c.id}
                        small
                        id={`cat-${c.id}`}
                        name="category"
                        value={c.id}
                        checked={form.categoryId === c.id}
                        onChange={() => {
                          set("categoryId", c.id);
                          setErrors((e) => ({ ...e, category: undefined }));
                        }}
                      >
                        <span aria-hidden="true" className="leading-none">
                          {c.emoji}
                        </span>
                        {c.name}
                      </Chip>
                    ))}
                    {chips.collapsible && (
                      <button
                        type="button"
                        onClick={() => setAllCategories((v) => !v)}
                        aria-expanded={allCategories}
                        className="press inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-3 text-[0.9375rem] font-semibold text-accent hover:bg-raised"
                      >
                        {allCategories ? "Fewer" : `More (${chips.hidden})`}
                        <Icon
                          name="chevronRight"
                          size={16}
                          className={`transition-transform ${allCategories ? "-rotate-90" : "rotate-90"}`}
                        />
                      </button>
                    )}
                    {errors.category && <FieldError id={ids.catErr}>{errors.category}</FieldError>}
                  </ChipGroup>

                  {/* Payment method + date share a row */}
                  <div className="grid gap-5 sm:grid-cols-[minmax(0,10rem)_1fr] sm:gap-4">
                    <SelectField
                      label={
                        form.type === "investment"
                          ? "From"
                          : form.type === "income"
                            ? "Received in"
                            : "Paid with"
                      }
                      value={form.method}
                      onChange={(v) => set("method", v as PaymentMethod)}
                      options={PAYMENT_METHODS.map((m) => ({
                        value: m,
                        label: PAYMENT_METHOD_LABELS[m],
                        emoji: PAYMENT_METHOD_EMOJI[m],
                      }))}
                    />

                    <ChipGroup legend="When" nowrap>
                      <Chip
                        name="date"
                        value="today"
                        checked={form.dateChoice === "today"}
                        onChange={() => set("dateChoice", "today")}
                      >
                        Today
                      </Chip>
                      <Chip
                        name="date"
                        value="yesterday"
                        checked={form.dateChoice === "yesterday"}
                        onChange={() => set("dateChoice", "yesterday")}
                      >
                        Yesterday
                      </Chip>
                      {/* Opens the calendar straight away; re-tapping reopens it. Enter/Space too. */}
                      <Chip
                        name="date"
                        value="pick"
                        checked={form.dateChoice === "pick"}
                        onChange={() => setPickerOpen(true)}
                        onClick={() => form.dateChoice === "pick" && setPickerOpen(true)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            setPickerOpen(true);
                          }
                        }}
                        labelRef={pickChipRef}
                        inputRef={pickInputRef}
                      >
                        <Icon name="calendar" size={18} />
                        {form.dateChoice === "pick" ? (
                          <>
                            <span className="sr-only">Picked date: </span>
                            {formatChipDate(form.pickedDate)}
                          </>
                        ) : (
                          <span className="sr-only">Pick a date</span>
                        )}
                      </Chip>
                      <DatePopover
                        open={pickerOpen}
                        onOpenChange={setPickerOpen}
                        anchor={pickChipRef}
                        returnFocus={pickInputRef}
                        value={occurredOn}
                        max={today}
                        onPick={(d) =>
                          setForm((f) => ({
                            ...f,
                            pickedDate: d,
                            dateChoice: dateChoiceFor(d, today),
                          }))
                        }
                      />
                    </ChipGroup>
                  </div>

                  {/* Note */}
                  <div>
                    <label htmlFor={ids.note} className="sr-only">
                      Note (optional)
                    </label>
                    <input
                      id={ids.note}
                      value={form.note}
                      onChange={(e) => set("note", e.target.value)}
                      placeholder="Add a note (optional)"
                      maxLength={140}
                      className="field-focus h-12 w-full rounded-2xl border-2 border-edge bg-bg px-4 placeholder:text-muted"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-col gap-3 border-t-2 border-line px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {errors.submit && (
                <p
                  id={ids.submitErr}
                  role="alert"
                  className="flex items-start gap-2 font-medium text-over"
                >
                  <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
                  {errors.submit}
                </p>
              )}
              {view === "describe" ? (
                <button
                  type="submit"
                  disabled={parse.isPending || saving}
                  className="press flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-lg font-bold text-on-accent hover:brightness-105 disabled:opacity-70"
                >
                  <Icon name="sparkle" size={20} />
                  {parse.isPending ? "Reading…" : saving ? "Adding…" : "Add"}
                </button>
              ) : (
                <div className="flex gap-3">
                  {editing ? (
                    <button
                      type="button"
                      onClick={deleteEditing}
                      disabled={saving}
                      className="press flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-edge px-4 font-semibold text-over hover:border-over disabled:opacity-60"
                    >
                      <Icon name="trash" size={20} />
                      Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void submit(true)}
                      disabled={saving}
                      aria-label="Save and add another"
                      className="press h-12 shrink-0 rounded-2xl border-2 border-edge px-4 font-semibold hover:border-ink disabled:opacity-60"
                    >
                      <span aria-hidden="true">+ Another</span>
                    </button>
                  )}
                  <button
                    ref={saveRef}
                    type="submit"
                    disabled={saving}
                    aria-describedby={errors.submit ? ids.submitErr : undefined}
                    className="press h-12 flex-1 rounded-2xl bg-accent px-5 text-lg font-bold text-on-accent hover:brightness-105 disabled:opacity-70"
                  >
                    {saving ? "Saving…" : saveLabel}
                  </button>
                </div>
              )}
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ------------------------------------------------------------------ */
/* Amount                                                              */
/* ------------------------------------------------------------------ */

/** Longest amount, in digits: ₹99,99,99,999.99 is plenty. */
const MAX_AMOUNT_DIGITS = 12;

/**
 * One key typed from outside the amount field, applied to its text: digits,
 * one decimal point (two places at most) and Backspace. Null = not an amount key.
 */
export function applyAmountKey(amount: string, key: string): string | null {
  if (key === "Backspace") return amount ? amount.slice(0, -1) : null;
  if (key === ".") return amount.includes(".") ? null : `${amount || "0"}.`;
  if (!/^[0-9]$/.test(key)) return null;
  if (/\.\d{2}$/.test(amount) || amount.replace(/\D/g, "").length >= MAX_AMOUNT_DIGITS) return null;
  return amount === "0" ? key : amount + key;
}

/**
 * The amount field. The input's own text is transparent and sits over a copy
 * whose characters rise into place as they're typed, so the caret, selection,
 * paste and screen readers all still use the real input.
 */
function AmountInput({
  ref,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  ref: Ref<HTMLInputElement>;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  describedBy?: string;
}) {
  const reduce = useReducedMotion();
  // Characters already there when the field appears (editing an entry) don't animate;
  // after a clear ("+ Another"), new ones do again.
  const [settled, setSettled] = useState(value.length);
  if (value.length < settled) setSettled(value.length);

  const text = "tabular text-4xl font-extrabold tracking-tight";
  return (
    <div className="relative h-16 w-full min-w-0">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre ${text}`}
      >
        {[...value].map((ch, i) => (
          <motion.span
            key={i}
            className="inline-block"
            initial={reduce || i < settled ? false : { y: "0.5em", opacity: 0, scale: 0.5 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 700, damping: 28, mass: 0.6 }}
          >
            {ch}
          </motion.span>
        ))}
      </div>
      <input
        ref={ref}
        id="amount"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        maxLength={MAX_AMOUNT_DIGITS + 4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`relative h-16 w-full min-w-0 bg-transparent text-transparent caret-ink outline-none placeholder:text-muted/60 focus-visible:outline-none ${text}`}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Category chips                                                      */
/* ------------------------------------------------------------------ */

/** How many chips show before "More". Short lists (≤ TOP + 2) always show in full. */
const TOP_CATEGORIES = 8;

/**
 * The most-used categories first (ties keep the user's own order), the rest
 * behind "More". Expanding appends the rest in the user's order, so the chips
 * already on screen never move. A picked category is always shown.
 */
export function rankCategoryChips<C extends { id: string }>(
  categories: C[],
  usage: Map<string, number>,
  showAll: boolean,
  selectedId: string | null,
) {
  const collapsible = categories.length > TOP_CATEGORIES + 2;
  if (!collapsible) return { shown: categories, collapsible, hidden: 0 };
  const top = [...categories]
    .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0))
    .slice(0, TOP_CATEGORIES);
  const topIds = new Set(top.map((c) => c.id));
  const rest = categories.filter((c) => !topIds.has(c.id));
  const shown = showAll ? [...top, ...rest] : [...top, ...rest.filter((c) => c.id === selectedId)];
  return { shown, collapsible, hidden: categories.length - TOP_CATEGORIES };
}

/* ------------------------------------------------------------------ */
/* Form primitives                                                     */
/* ------------------------------------------------------------------ */

function TypeSwitch({ value, onChange }: { value: TxType; onChange: (t: TxType) => void }) {
  const group = useId();
  return (
    <fieldset>
      <legend className="sr-only">Entry type</legend>
      <LayoutGroup id={group}>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-bg p-1">
          {TX_TYPES.map((t) => {
            const checked = value === t;
            return (
              <label
                key={t}
                className={`relative grid h-10 cursor-pointer place-items-center rounded-xl font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                  checked ? "text-on-accent" : "text-muted hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name="type"
                  value={t}
                  checked={checked}
                  onChange={() => onChange(t)}
                  className="sr-only"
                />
                {checked && (
                  <motion.span
                    layoutId="type-pill"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-accent"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                  />
                )}
                <span className="relative">{TX_TYPE_LABELS[t]}</span>
              </label>
            );
          })}
        </div>
      </LayoutGroup>
    </fieldset>
  );
}

/** Manual or AI: two full-width tabs under the title. */
function ModeSwitch({ value, onChange }: { value: EntryMode; onChange: (m: EntryMode) => void }) {
  const options: { id: EntryMode; label: string; icon: "pencil" | "sparkle" }[] = [
    { id: "manual", label: "Manual", icon: "pencil" },
    { id: "describe", label: "AI", icon: "sparkle" },
  ];
  return (
    <fieldset>
      <legend className="sr-only">How to add</legend>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-bg p-1">
        {options.map((o) => {
          const checked = value === o.id;
          return (
            <label
              key={o.id}
              className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-colors select-none has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                checked ? "bg-raised text-ink" : "text-muted hover:text-ink"
              }`}
            >
              <input
                type="radio"
                name="mode"
                value={o.id}
                checked={checked}
                onChange={() => onChange(o.id)}
                className="sr-only"
              />
              <Icon name={o.icon} size={18} className={checked ? "text-accent" : undefined} />
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ChipGroup({
  legend,
  errorId,
  nowrap = false,
  children,
}: {
  legend: string;
  errorId?: string;
  nowrap?: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset aria-describedby={errorId}>
      <legend className="label">{legend}</legend>
      <div className={`mt-1.5 flex gap-1.5 ${nowrap ? "" : "flex-wrap"}`}>{children}</div>
    </fieldset>
  );
}

function Chip({
  small = false,
  id,
  name,
  value,
  checked,
  onChange,
  onClick,
  onKeyDown,
  labelRef,
  inputRef,
  children,
}: {
  /** Tighter chip for long lists (categories). */
  small?: boolean;
  id?: string;
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  onClick?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  labelRef?: Ref<HTMLLabelElement>;
  inputRef?: Ref<HTMLInputElement>;
  children: ReactNode;
}) {
  return (
    <label
      ref={labelRef}
      onClick={onClick}
      className={`field-focus inline-flex ${small ? "h-10 text-[0.9375rem]" : "h-12 min-w-12"} shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 font-medium whitespace-nowrap transition-colors select-none ${
        checked ? "border-accent bg-accent/15 text-accent" : "border-edge hover:border-ink"
      }`}
    >
      <input
        ref={inputRef}
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        onKeyDown={onKeyDown}
        className="sr-only"
      />
      {children}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`flex h-8 w-14 items-center rounded-full border-2 p-0.5 transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
          checked ? "border-accent bg-accent" : "border-edge bg-bg"
        }`}
      >
        <span
          className={`size-6 rounded-full transition-transform duration-300 ease-(--ease-spring) ${
            checked ? "translate-x-6 bg-on-accent" : "translate-x-0 bg-muted"
          }`}
        />
      </span>
    </span>
  );
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-2 flex w-full items-center gap-2 font-medium text-over">
      <Icon name="alert" size={18} className="shrink-0" />
      {children}
    </p>
  );
}
