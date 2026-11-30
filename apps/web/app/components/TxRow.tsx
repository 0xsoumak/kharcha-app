import {
  PAYMENT_METHOD_LABELS,
  formatLongDate,
  formatRelativeDay,
  type Category,
  type LocalDate,
  type Transaction,
} from "@kharcha/shared";
import { useAddEntry } from "./AddEntry";
import { Amount } from "./Amount";
import { CategoryEmoji } from "./CategoryEmoji";

export function txTitle(t: Transaction, category?: Category) {
  return t.note || category?.name || "Entry";
}

/** One entry. The whole row is a button that opens it for editing. */
export function TxRowButton({
  t,
  category,
  today,
  showDate = true,
}: {
  t: Transaction;
  category?: Category;
  today: LocalDate;
  showDate?: boolean;
}) {
  const { open } = useAddEntry();
  const title = txTitle(t, category);
  const isIncome = t.type === "income";
  const what =
    t.type === "investment" ? `Invested${category ? ` · ${category.name}` : ""}` : category?.name;
  const meta = [what, PAYMENT_METHOD_LABELS[t.paymentMethod]].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={() => open(t)}
      className="flex min-h-16 w-full min-w-0 items-center justify-between gap-4 rounded-2xl px-3 py-2.5 text-left hover:bg-raised"
    >
      <span className="flex min-w-0 items-center gap-3">
        <CategoryEmoji emoji={category?.emoji} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-muted">
            {meta}
            {showDate && (
              <>
                {" · "}
                <time dateTime={t.occurredOn} title={formatLongDate(t.occurredOn)}>
                  {formatRelativeDay(t.occurredOn, today)}
                </time>
              </>
            )}
          </span>
        </span>
      </span>
      <span className={`shrink-0 text-lg font-bold ${isIncome ? "text-accent" : ""}`}>
        {isIncome && <span aria-hidden="true">+</span>}
        <Amount paise={t.amountPaise} />
        {isIncome && <span className="sr-only"> income</span>}
        {t.type === "investment" && <span className="sr-only"> invested</span>}
        <span className="sr-only">. Edit</span>
      </span>
    </button>
  );
}
