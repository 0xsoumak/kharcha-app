// Activity's filters, shared by the Activity tab and the Filters screen. Kept in
// memory for the session (like the web's URL), so they survive switching tabs.
import type { TransactionListFilters } from "@kharcha/api-client/react";
import {
  PAYMENT_METHOD_LABELS,
  TX_TYPE_NOUNS,
  formatPaise,
  rangeLabel,
  rangeQuery,
  type Category,
  type LocalDate,
  type PaymentMethod,
  type RangeValue,
  type TxType,
} from "@kharcha/shared";
import { useSyncExternalStore } from "react";

export interface ActivityFilters {
  range: RangeValue;
  type?: TxType;
  categoryId?: string;
  method?: PaymentMethod;
  /** Only entries of at least this many rupees. */
  minRupees?: number;
}

export const NO_FILTERS: ActivityFilters = { range: { preset: "cycle" } };

let current: ActivityFilters = NO_FILTERS;
const listeners = new Set<() => void>();

export function setActivityFilters(next: ActivityFilters) {
  current = next;
  for (const l of listeners) l();
}

export function useActivityFilters(): ActivityFilters {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

/** The Activity search, so the Filters screen's count matches what Apply will show. */
let search = "";
export const activitySearch = () => search;
export function setActivitySearch(q: string) {
  search = q;
}

/** The list query for these filters plus a search. */
export function toQuery(
  f: ActivityFilters,
  q: string,
  today: LocalDate,
  startDay: number,
): TransactionListFilters {
  return {
    ...rangeQuery(f.range, today, startDay),
    ...(f.type && { type: f.type }),
    ...(f.categoryId && { categoryId: f.categoryId }),
    ...(f.method && { method: f.method }),
    ...(f.minRupees && { minPaise: f.minRupees * 100 }),
    ...(q && { q }),
  };
}

export const amountLabel = (rupees: number) => `${formatPaise(rupees * 100, { round: true })}+`;

/** One removable pill per filter that's set (a range other than "This cycle" counts). */
export function activePills(
  f: ActivityFilters,
  categories: Category[],
  today: LocalDate,
): { key: keyof ActivityFilters; label: string; clear: ActivityFilters }[] {
  const pills: { key: keyof ActivityFilters; label: string; clear: ActivityFilters }[] = [];
  if (f.range.preset !== "cycle")
    pills.push({
      key: "range",
      label: rangeLabel(f.range, today),
      clear: { ...f, range: NO_FILTERS.range },
    });
  if (f.type)
    pills.push({ key: "type", label: TX_TYPE_NOUNS[f.type], clear: { ...f, type: undefined } });
  if (f.categoryId) {
    const cat = categories.find((c) => c.id === f.categoryId);
    pills.push({
      key: "categoryId",
      label: cat ? `${cat.emoji} ${cat.name}` : "Category",
      clear: { ...f, categoryId: undefined },
    });
  }
  if (f.method)
    pills.push({
      key: "method",
      label: PAYMENT_METHOD_LABELS[f.method],
      clear: { ...f, method: undefined },
    });
  if (f.minRupees)
    pills.push({
      key: "minRupees",
      label: amountLabel(f.minRupees),
      clear: { ...f, minRupees: undefined },
    });
  return pills;
}
