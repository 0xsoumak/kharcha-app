// Cycle summary math. `buildSummary` works on aggregates — sums per (type,
// category) and expense per day — so the API can feed it SQL GROUP BYs.
// `computeSummary` folds a transaction list into the same aggregates; it
// powers the mock data layer and doubles as the reference for tests.
import { addDays } from "./dates";
import { cycleProgress, isInCycle, type Cycle, type CycleProgress } from "./cycle";
import { forecastSpend, steadyPaceToday } from "./pace";
import type { Budget, Category, LocalDate, Transaction } from "./types";

/** Share of a limit at which a category counts as "near". */
export const NEAR_LIMIT_RATIO = 0.85;

export type LimitStatus = "none" | "ok" | "near" | "over";

export interface CategorySummary {
  category: Category;
  spentPaise: number;
  limitPaise: number | null;
  /** spent ÷ limit, or null without a limit. */
  ratio: number | null;
  status: LimitStatus;
}

export interface CycleSummary {
  cycle: Cycle;
  progress: CycleProgress;
  spentPaise: number;
  incomePaise: number;
  /** Money put into investments this cycle (not spending). */
  investedPaise: number;
  /** Where it went, largest first. */
  investments: { category: Category; paise: number }[];
  /** Income − spent − invested. */
  keptPaise: number;
  capPaise: number | null;
  leftPaise: number | null;
  capStatus: LimitStatus;
  /** What spending "should" be by today at a steady pace (null without a cap). */
  steadyPaiseToday: number | null;
  /** Positive when spending is ahead of steady pace. */
  aheadOfPacePaise: number | null;
  /** Likely total spend by the end of the cycle. */
  forecastPaise: number;
  categories: CategorySummary[];
  /** Per day through today (or the cycle end): total spend, day-to-day (flexible) spend, running total. */
  daily: { date: LocalDate; spentPaise: number; flexiblePaise: number; runningPaise: number }[];
}

/** One aggregate row: the sum for a (type, category) pair in a cycle. */
export interface TypeCategoryTotal {
  type: Transaction["type"];
  categoryId: string | null;
  paise: number;
}

/** Expense on one day: the total and its day-to-day (non-fixed) part. */
export interface DailySpend {
  date: LocalDate;
  spentPaise: number;
  flexiblePaise: number;
}

/** Limits in force for one cycle: category id (null = overall cap) → paise. */
export type LimitMap = Map<string | null, number>;

/** The limit in force for `categoryId` (null = overall cap) during the cycle starting `cycleStart`. */
export function effectiveBudget(
  budgets: Budget[],
  categoryId: string | null,
  cycleStart: LocalDate,
): Budget | undefined {
  let best: Budget | undefined;
  for (const b of budgets) {
    if (b.categoryId !== categoryId || b.effectiveFromCycle > cycleStart) continue;
    if (!best || b.effectiveFromCycle > best.effectiveFromCycle) best = b;
  }
  return best && best.amountPaise > 0 ? best : undefined;
}

/** Every limit in force for the cycle starting `cycleStart` (removed limits left out). */
export function effectiveLimits(budgets: Budget[], cycleStart: LocalDate): LimitMap {
  const out: LimitMap = new Map();
  for (const id of new Set(budgets.map((b) => b.categoryId))) {
    const b = effectiveBudget(budgets, id, cycleStart);
    if (b) out.set(id, b.amountPaise);
  }
  return out;
}

export function limitStatus(spent: number, limit: number | null): LimitStatus {
  if (limit == null) return "none";
  if (spent > limit) return "over";
  if (spent >= limit * NEAR_LIMIT_RATIO) return "near";
  return "ok";
}

const STATUS_RANK: Record<LimitStatus, number> = { over: 0, near: 1, ok: 2, none: 3 };

/** A limit of 0 (or none) means "no limit". */
const limitIn = (limits: LimitMap, id: string | null) => {
  const l = limits.get(id);
  return l != null && l > 0 ? l : null;
};

export function buildSummary(input: {
  cycle: Cycle;
  today: LocalDate;
  categories: Category[];
  limits: LimitMap;
  totals: TypeCategoryTotal[];
  daily: DailySpend[];
}): CycleSummary {
  const { cycle, today, categories, limits, totals } = input;
  const progress = cycleProgress(cycle, today);
  const natureOf = new Map(categories.map((c) => [c.id, c.nature]));

  const byCategory = new Map<string, number>();
  const investedBy = new Map<string, number>();
  let spent = 0;
  let income = 0;
  let invested = 0;
  let fixedSpent = 0;
  for (const t of totals) {
    if (t.type === "expense") {
      spent += t.paise;
      if (t.categoryId) {
        byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + t.paise);
        if (natureOf.get(t.categoryId) === "fixed") fixedSpent += t.paise;
      }
    } else if (t.type === "income") {
      income += t.paise;
    } else if (t.type === "investment") {
      invested += t.paise;
      if (t.categoryId) {
        investedBy.set(t.categoryId, (investedBy.get(t.categoryId) ?? 0) + t.paise);
      }
    }
  }

  const catById = new Map(categories.map((c) => [c.id, c]));
  const investments = [...investedBy]
    .filter(([id, paise]) => paise > 0 && catById.has(id))
    .map(([id, paise]) => ({ category: catById.get(id)!, paise }))
    .sort((a, b) => b.paise - a.paise);

  const cap = limitIn(limits, null);

  const categorySummaries: CategorySummary[] = categories
    .filter((c) => c.kind === "expense" && (!c.archivedAt || byCategory.has(c.id)))
    .map((category) => {
      const s = byCategory.get(category.id) ?? 0;
      const limit = limitIn(limits, category.id);
      return {
        category,
        spentPaise: s,
        limitPaise: limit,
        ratio: limit ? s / limit : null,
        status: limitStatus(s, limit),
      };
    })
    .filter((c) => c.spentPaise !== 0 || c.limitPaise != null)
    .sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
        (b.ratio ?? 0) - (a.ratio ?? 0) ||
        b.spentPaise - a.spentPaise,
    );

  const forecast = forecastSpend({
    fixedPaise: fixedSpent,
    flexiblePaise: spent - fixedSpent,
    progress,
    cycle,
  });
  const steady = steadyPaceToday(cap, progress);

  const byDay = new Map(input.daily.map((d) => [d.date, d]));
  const daily: CycleSummary["daily"] = [];
  let running = 0;
  for (let i = 0; i < progress.elapsed; i++) {
    const date = addDays(cycle.start, i);
    const d = byDay.get(date);
    const s = d?.spentPaise ?? 0;
    running += s;
    daily.push({
      date,
      spentPaise: s,
      flexiblePaise: d?.flexiblePaise ?? 0,
      runningPaise: running,
    });
  }

  return {
    cycle,
    progress,
    spentPaise: spent,
    incomePaise: income,
    investedPaise: invested,
    investments,
    keptPaise: income - spent - invested,
    capPaise: cap,
    leftPaise: cap != null ? cap - spent : null,
    capStatus: limitStatus(spent, cap),
    steadyPaiseToday: steady,
    aheadOfPacePaise: steady != null ? spent - steady : null,
    forecastPaise: forecast,
    categories: categorySummaries,
    daily,
  };
}

export function computeSummary(input: {
  cycle: Cycle;
  today: LocalDate;
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
}): CycleSummary {
  const { cycle, today, transactions, categories, budgets } = input;
  const natureOf = new Map(categories.map((c) => [c.id, c.nature]));
  const totals = new Map<string, TypeCategoryTotal>();
  const daily = new Map<LocalDate, DailySpend>();

  for (const t of transactions) {
    if (t.deletedAt || !isInCycle(t.occurredOn, cycle)) continue;
    const key = `${t.type}|${t.categoryId ?? ""}`;
    const total = totals.get(key) ?? { type: t.type, categoryId: t.categoryId, paise: 0 };
    total.paise += t.amountPaise;
    totals.set(key, total);
    if (t.type === "expense") {
      const d = daily.get(t.occurredOn) ?? { date: t.occurredOn, spentPaise: 0, flexiblePaise: 0 };
      d.spentPaise += t.amountPaise;
      if (!t.categoryId || natureOf.get(t.categoryId) !== "fixed") d.flexiblePaise += t.amountPaise;
      daily.set(t.occurredOn, d);
    }
  }

  return buildSummary({
    cycle,
    today,
    categories,
    limits: effectiveLimits(budgets, cycle.start),
    totals: [...totals.values()],
    daily: [...daily.values()],
  });
}
