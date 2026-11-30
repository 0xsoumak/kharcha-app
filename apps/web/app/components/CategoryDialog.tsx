import { Dialog } from "@base-ui/react/dialog";
import {
  SUGGESTED_EMOJIS,
  firstEmoji,
  type Category,
  type CategoryKind,
  type CategoryNature,
} from "@kharcha/shared";
import { useId, useRef, useState, type FormEvent } from "react";
import { useCreateCategory, useUpdateCategory } from "../data/hooks";
import { errorMessage } from "../lib/api";
import { CategoryEmoji } from "./CategoryEmoji";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

/** Add a category (no `editing`) or edit one. */
export function CategoryDialog({
  open,
  onOpenChange,
  kind,
  editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: CategoryKind;
  editing?: Category | null;
}) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📦");
  const [custom, setCustom] = useState("");
  const [nature, setNature] = useState<CategoryNature>("flexible");
  const [error, setError] = useState<{ field: "name" | "emoji" | "form"; message: string } | null>(
    null,
  );
  const nameRef = useRef<HTMLInputElement>(null);
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const toast = useToast();
  const ids = { name: useId(), custom: useId(), err: useId() };
  const effectiveKind = editing?.kind ?? kind;
  const saving = create.isPending || update.isPending;

  // Fresh fields each time the dialog opens (or switches category). Reset
  // during render, not in an effect, so there's no flash of stale values.
  const openKey = open ? (editing?.id ?? "new") : null;
  const [seenKey, setSeenKey] = useState<string | null>(null);
  if (openKey !== seenKey) {
    setSeenKey(openKey);
    if (openKey) {
      setName(editing?.name ?? "");
      setEmoji(editing?.emoji ?? "📦");
      setCustom("");
      setNature(editing?.nature ?? "flexible");
      setError(null);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError({ field: "name", message: "Give the category a name." });
      nameRef.current?.focus();
      return;
    }
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, patch: { name, emoji, nature } });
        toast({ message: `Saved “${name.trim()}”` });
      } else {
        const cat = await create.mutateAsync({ name, emoji, nature, kind: effectiveKind });
        toast({ message: `Added ${cat.emoji} ${cat.name}` });
      }
      onOpenChange(false);
    } catch (err) {
      const message = errorMessage(err, "Couldn’t save. Try again.");
      setError({
        field: /emoji/i.test(message) ? "emoji" : /name|exists/i.test(message) ? "name" : "form",
        message,
      });
    }
  }

  const options = SUGGESTED_EMOJIS.includes(emoji)
    ? SUGGESTED_EMOJIS
    : [emoji, ...SUGGESTED_EMOJIS];

  return (
    <Dialog.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          initialFocus={nameRef}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[100dvh] flex-col rounded-t-[2rem] border-t-2 border-line bg-surface shadow-2xl transition-[transform,opacity] duration-300 ease-(--ease-out-quint) data-[ending-style]:translate-y-8 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-full md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[calc(100dvh-4rem)] md:w-[min(34rem,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[2rem] md:border-2 md:data-[ending-style]:translate-y-[-48%] md:data-[starting-style]:translate-y-[-46%] md:data-[starting-style]:opacity-0"
        >
          <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between gap-4 px-6 pt-6">
              <Dialog.Title className="text-2xl font-extrabold tracking-tight">
                {editing
                  ? "Edit category"
                  : `New ${effectiveKind === "income" ? "income" : effectiveKind === "investment" ? "investment" : "spending"} category`}
              </Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className="press grid size-12 place-items-center rounded-2xl bg-raised hover:bg-line"
              >
                <Icon name="x" size={22} />
              </Dialog.Close>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pt-5 pb-6">
              {/* Preview + name */}
              <div className="flex items-end gap-4">
                <CategoryEmoji emoji={emoji} size="lg" />
                <div className="min-w-0 flex-1">
                  <label htmlFor={ids.name} className="label">
                    Name
                  </label>
                  <input
                    ref={nameRef}
                    id={ids.name}
                    value={name}
                    maxLength={40}
                    placeholder={
                      effectiveKind === "income"
                        ? "e.g. Rent received"
                        : effectiveKind === "investment"
                          ? "e.g. US stocks"
                          : "e.g. Pets"
                    }
                    onChange={(e) => {
                      setName(e.target.value);
                      setError(null);
                    }}
                    aria-invalid={error?.field === "name" ? true : undefined}
                    aria-describedby={error?.field === "name" ? ids.err : undefined}
                    className={`field-focus mt-2 h-14 w-full rounded-2xl border-2 bg-bg px-4 text-xl font-semibold placeholder:font-normal placeholder:text-muted ${
                      error?.field === "name" ? "border-over" : "border-edge"
                    }`}
                  />
                </div>
              </div>

              {/* Emoji */}
              <fieldset aria-describedby={error?.field === "emoji" ? ids.err : undefined}>
                <legend className="label">Emoji</legend>
                <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1.5">
                  {options.map((e) => (
                    <label
                      key={e}
                      className={`press grid h-12 cursor-pointer place-items-center rounded-xl text-2xl has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                        emoji === e ? "bg-accent ring-2 ring-accent" : "hover:bg-raised"
                      }`}
                    >
                      <input
                        type="radio"
                        name="emoji"
                        value={e}
                        checked={emoji === e}
                        onChange={() => {
                          setEmoji(e);
                          setError(null);
                        }}
                        className="sr-only"
                      />
                      {e}
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <label htmlFor={ids.custom} className="text-sm text-muted">
                    Or type any emoji
                  </label>
                  <input
                    id={ids.custom}
                    value={custom}
                    maxLength={16}
                    onChange={(e) => {
                      setCustom(e.target.value);
                      const picked = firstEmoji(e.target.value);
                      if (picked) {
                        setEmoji(picked);
                        setError(null);
                      }
                    }}
                    className="field-focus h-12 w-24 rounded-2xl border-2 border-edge bg-bg px-3 text-center text-2xl"
                  />
                </div>
              </fieldset>

              {/* Nature */}
              {effectiveKind === "expense" && (
                <fieldset>
                  <legend className="label">How it behaves</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {(
                      [
                        ["flexible", "Flexible", "Varies day to day — food, travel, shopping"],
                        ["fixed", "Fixed", "About the same each cycle — rent, EMI, bills"],
                      ] as const
                    ).map(([value, title, hint]) => (
                      <label
                        key={value}
                        className={`press field-focus flex cursor-pointer flex-col gap-0.5 rounded-2xl border-2 p-4 ${
                          nature === value
                            ? "border-accent bg-raised"
                            : "border-edge hover:border-ink"
                        }`}
                      >
                        <input
                          type="radio"
                          name="nature"
                          value={value}
                          checked={nature === value}
                          onChange={() => setNature(value)}
                          className="sr-only"
                        />
                        <span className="flex items-center justify-between font-bold">
                          {title}
                          {nature === value && (
                            <Icon name="check" size={18} strokeWidth={3} className="text-accent" />
                          )}
                        </span>
                        <span className="text-sm text-muted">{hint}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t-2 border-line px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {error && (
                <p
                  id={ids.err}
                  role="alert"
                  className="flex items-center gap-2 font-medium text-over"
                >
                  <Icon name="alert" size={20} className="shrink-0" />
                  {error.message}
                </p>
              )}
              <button
                type="submit"
                disabled={saving}
                className="press h-14 rounded-2xl bg-accent px-5 text-lg font-bold text-on-accent hover:brightness-105 disabled:opacity-70"
              >
                {saving ? "Saving…" : editing ? "Save changes" : "Add category"}
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
