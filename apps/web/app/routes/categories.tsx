import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Category, CategoryKind, CategoryNature } from "@kharcha/shared";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { CategoryDialog } from "../components/CategoryDialog";
import { CategoryEmoji } from "../components/CategoryEmoji";
import { Icon } from "../components/Icon";
import { useToast } from "../components/Toast";
import {
  useAllCategories,
  useFailToast,
  useReorderCategories,
  useUpdateCategory,
} from "../data/hooks";

export function meta() {
  return [{ title: "Categories · Settings · Kharcha" }];
}

const KIND_LABEL: Record<CategoryKind, string> = {
  expense: "Spending",
  income: "Income",
  investment: "Investing",
};

export default function Categories() {
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [dialog, setDialog] = useState<{ open: boolean; editing: Category | null }>({
    open: false,
    editing: null,
  });
  const all = useAllCategories();
  const active = (all.data ?? []).filter((c) => c.kind === kind && !c.archivedAt);
  const archived = (all.data ?? []).filter((c) => c.kind === kind && c.archivedAt);

  const openNew = () => setDialog({ open: true, editing: null });
  const openEdit = (c: Category) => setDialog({ open: true, editing: c });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            to="/settings"
            className="press mb-2 -ml-2 inline-flex h-11 items-center gap-1.5 rounded-xl px-2 font-semibold text-muted hover:text-ink"
          >
            <Icon name="chevronLeft" size={20} />
            Settings
          </Link>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Categories</h1>
          <p className="mt-2 text-muted">
            Drag <Icon name="grip" size={16} strokeWidth={3.5} className="inline align-[-2px]" /> to
            reorder. Set limits in{" "}
            <Link to="/budgets" className="font-semibold text-accent underline underline-offset-4">
              Budgets
            </Link>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="press flex h-14 items-center gap-2 rounded-2xl bg-accent px-5 font-bold text-on-accent hover:brightness-105"
        >
          <Icon name="plus" size={22} strokeWidth={2.8} />
          New category
        </button>
      </header>

      <fieldset>
        <legend className="sr-only">Category type</legend>
        <div className="inline-grid grid-cols-3 gap-2">
          {(["expense", "income", "investment"] as const).map((k) => (
            <label
              key={k}
              className={`press field-focus inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 px-5 font-semibold ${
                kind === k
                  ? "border-ink bg-ink text-bg"
                  : "border-edge text-muted hover:border-ink hover:text-ink"
              }`}
            >
              <input
                type="radio"
                name="kind"
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>

      {all.isPending ? (
        <div
          className="h-96 animate-pulse rounded-[2rem] bg-surface"
          aria-busy="true"
          aria-label="Loading categories"
        />
      ) : all.isError ? (
        <p className="text-muted">Couldn’t load categories.</p>
      ) : (
        <Group
          title={KIND_LABEL[kind]}
          hint={
            kind === "expense" ? (
              <>
                <strong className="font-semibold text-ink">Flex</strong> varies day to day (food,
                shopping). <strong className="font-semibold text-ink">Fixed</strong> is about the
                same every cycle (rent, EMI) — the forecast counts it once instead of projecting it
                forward.
              </>
            ) : kind === "investment" ? (
              <>
                Where your money is put to work. Investing isn’t spending — it never counts toward
                caps or pace.
              </>
            ) : undefined
          }
          items={active}
          onEdit={openEdit}
          showNature={kind === "expense"}
        />
      )}

      {archived.length > 0 && (
        <details className="group rounded-[2rem] bg-surface p-6 sm:p-8">
          <summary className="press flex h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl text-xl font-extrabold tracking-tight [&::-webkit-details-marker]:hidden">
            Archived ({archived.length})
            <Icon
              name="chevronRight"
              size={22}
              className="transition-transform group-open:rotate-90"
            />
          </summary>
          <p className="mt-2 text-muted">
            Archived categories keep their history but don’t show up when adding entries.
          </p>
          <ul className="mt-4 flex flex-col">
            {archived.map((c) => (
              <ArchivedRow key={c.id} c={c} />
            ))}
          </ul>
        </details>
      )}

      <CategoryDialog
        open={dialog.open}
        editing={dialog.editing}
        kind={kind}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* A sortable group                                                    */
/* ------------------------------------------------------------------ */

function Group({
  title,
  hint,
  items,
  onEdit,
  showNature = false,
}: {
  title: string;
  hint?: ReactNode;
  items: Category[];
  onEdit: (c: Category) => void;
  showNature?: boolean;
}) {
  const headingId = `group-${title.replace(/\W+/g, "-").toLowerCase()}`;
  const reorder = useReorderCategories();
  const failToast = useFailToast("Couldn’t save the new order. Try again.");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((c) => c.id);

  const { announcements, instructions } = useMemo(() => {
    const name = (id: UniqueIdentifier) => items.find((c) => c.id === id)?.name ?? "Category";
    const pos = (id: UniqueIdentifier) =>
      `position ${ids.indexOf(String(id)) + 1} of ${ids.length}`;
    const a: Announcements = {
      onDragStart: ({ active }) => `Picked up ${name(active.id)}, ${pos(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${name(active.id)} moved to ${pos(over.id)}.`
          : `${name(active.id)} is not over a position.`,
      onDragEnd: ({ active, over }) =>
        over ? `${name(active.id)} dropped at ${pos(over.id)}.` : `${name(active.id)} dropped.`,
      onDragCancel: ({ active }) => `Cancelled. ${name(active.id)} is back where it was.`,
    };
    return {
      announcements: a,
      instructions: {
        draggable:
          "To reorder, press Space or Enter to pick up. Use the up and down arrow keys to move, Space or Enter to drop, Escape to cancel.",
      },
    };
  }, [items, ids]);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    reorder.mutate(arrayMove(ids, from, to), { onError: failToast });
  }

  return (
    <section aria-labelledby={headingId} className="rounded-[2rem] bg-surface p-6 sm:p-8">
      <h2 id={headingId} className="text-2xl font-extrabold tracking-tight">
        {title} <span className="font-mono text-base font-semibold text-muted">{items.length}</span>
      </h2>
      {hint && <p className="mt-1 text-muted">{hint}</p>}
      {items.length === 0 ? (
        <p className="mt-6 rounded-2xl border-2 border-dashed border-edge p-6 text-muted">
          No categories yet. Add one with New category.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={onDragEnd}
          accessibility={{ announcements, screenReaderInstructions: instructions }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="mt-4 flex flex-col">
              {items.map((c) => (
                <SortableRow key={c.id} c={c} onEdit={onEdit} showNature={showNature} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}

function SortableRow({
  c,
  onEdit,
  showNature,
}: {
  c: Category;
  onEdit: (c: Category) => void;
  showNature: boolean;
}) {
  const update = useUpdateCategory();
  const failToast = useFailToast();
  const toast = useToast();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: c.id,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex items-center gap-1 border-b-2 py-2 last:border-b-0 ${
        isDragging
          ? "z-10 rounded-2xl border-transparent bg-raised shadow-2xl ring-2 ring-accent"
          : "border-line"
      }`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${c.name}`}
        className={`grid h-12 w-11 shrink-0 touch-none place-items-center rounded-xl text-muted hover:bg-raised hover:text-ink ${
          isDragging ? "cursor-grabbing text-accent" : "cursor-grab"
        }`}
      >
        <Icon name="grip" size={22} strokeWidth={3.5} />
      </button>

      <button
        type="button"
        onClick={() => onEdit(c)}
        aria-label={`Edit ${c.name}`}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 text-left hover:bg-raised"
      >
        <CategoryEmoji emoji={c.emoji} />
        <span className="truncate text-lg font-semibold">{c.name}</span>
      </button>

      {showNature && <NatureToggle c={c} />}

      <button
        type="button"
        onClick={() => {
          update.mutate({ id: c.id, patch: { archived: true } }, { onError: failToast });
          toast({
            message: `Archived ${c.emoji} ${c.name}`,
            action: {
              label: "Undo",
              onAction: () =>
                update.mutate({ id: c.id, patch: { archived: false } }, { onError: failToast }),
            },
          });
        }}
        aria-label={`Archive ${c.name}`}
        title={`Archive ${c.name}`}
        className="press grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-raised hover:text-ink"
      >
        <Icon name="archive" size={20} />
      </button>
    </li>
  );
}

/** Flex | Fixed segmented toggle. Switches in place — the row never moves. */
function NatureToggle({ c }: { c: Category }) {
  const update = useUpdateCategory();
  const failToast = useFailToast();
  const options: [CategoryNature, string][] = [
    ["flexible", "Flex"],
    ["fixed", "Fixed"],
  ];

  function choose(nature: CategoryNature) {
    if (nature !== c.nature) update.mutate({ id: c.id, patch: { nature } }, { onError: failToast });
  }

  return (
    <div
      role="group"
      aria-label={`${c.name}: flexible or fixed`}
      className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl border-2 border-edge p-0.5"
    >
      {options.map(([value, label]) => {
        const on = c.nature === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => choose(value)}
            className={`h-10 min-w-12 rounded-[0.6rem] px-2 font-mono text-xs font-bold tracking-wider uppercase transition-colors duration-200 ${
              on ? "bg-ink text-bg" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function ArchivedRow({ c }: { c: Category }) {
  const update = useUpdateCategory();
  const failToast = useFailToast();
  return (
    <li className="flex items-center justify-between gap-3 border-b-2 border-line py-3 last:border-b-0">
      <span className="flex min-w-0 items-center gap-3 opacity-70">
        <CategoryEmoji emoji={c.emoji} size="sm" />
        <span className="truncate text-lg font-semibold">{c.name}</span>
      </span>
      <button
        type="button"
        onClick={() =>
          update.mutate({ id: c.id, patch: { archived: false } }, { onError: failToast })
        }
        aria-label={`Restore ${c.name}`}
        className="press flex h-11 items-center gap-2 rounded-xl px-3 font-semibold text-accent hover:bg-raised"
      >
        <Icon name="restore" size={18} />
        Restore
      </button>
    </li>
  );
}
