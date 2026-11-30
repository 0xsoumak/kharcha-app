// Queries shared by the money routes. Every function takes the user id and
// puts it in the WHERE clause itself — nothing here can read across users.
import { budgets, categories, transactions, type Db } from "@kharcha/db";
import type {
  Budget,
  Category,
  DailySpend,
  DatedTotal,
  LimitMap,
  LocalDate,
  Transaction,
  TypeCategoryTotal,
} from "@kharcha/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

type TxRow = typeof transactions.$inferSelect;
type CategoryRow = typeof categories.$inferSelect;

export const toTransaction = (r: TxRow): Transaction => ({
  id: r.id,
  type: r.type,
  amountPaise: r.amountPaise,
  categoryId: r.categoryId,
  paymentMethod: r.paymentMethod,
  note: r.note,
  occurredOn: r.occurredOn,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
});

export const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  nature: r.nature,
  emoji: r.emoji,
  sort: r.sort,
  archivedAt: r.archivedAt,
});

/** Display order: by `sort`, then name. */
export async function listCategories(db: Db, userId: string, opts: { archived?: boolean } = {}) {
  const rows = await db
    .select()
    .from(categories)
    .where(
      and(eq(categories.userId, userId), opts.archived ? undefined : isNull(categories.archivedAt)),
    )
    .orderBy(asc(categories.sort), asc(categories.name))
    .all();
  return rows.map(toCategory);
}

export async function findCategory(db: Db, userId: string, id: string) {
  const row = await db
    .select()
    .from(categories)
    .where(and(eq(categories.userId, userId), eq(categories.id, id)))
    .get();
  return row ? toCategory(row) : undefined;
}

/**
 * Limits in force for the cycle starting `cycleStart`: for each category (and
 * the overall cap, NULL), the latest row with effective_from_cycle <= cycle.
 * Rows of 0 (limit removed) are returned too; `buildSummary` treats them as none.
 */
export async function limitsFor(db: Db, userId: string, cycleStart: LocalDate): Promise<LimitMap> {
  const rows = await db.all<{ category_id: string | null; amount_paise: number }>(sql`
    SELECT category_id, amount_paise FROM (
      SELECT category_id, amount_paise,
        ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY effective_from_cycle DESC) AS rn
      FROM ${budgets}
      WHERE user_id = ${userId} AND effective_from_cycle <= ${cycleStart}
    ) WHERE rn = 1`);
  return new Map(rows.map((r) => [r.category_id, r.amount_paise]));
}

/** Sums per (type, category) of live entries dated `from`..`to` (inclusive). */
export async function totalsBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<TypeCategoryTotal[]> {
  const rows = await db.all<{
    type: TypeCategoryTotal["type"];
    category_id: string | null;
    paise: number;
  }>(sql`
    SELECT type, category_id, SUM(amount_paise) AS paise
    FROM ${transactions}
    WHERE user_id = ${userId} AND deleted_at IS NULL
      AND occurred_on BETWEEN ${from} AND ${to}
    GROUP BY type, category_id`);
  return rows.map((r) => ({ type: r.type, categoryId: r.category_id, paise: r.paise }));
}

/** Expense per day, split into total and day-to-day (not fixed-category) spend. */
export async function dailySpendBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DailySpend[]> {
  const rows = await db.all<{ date: string; spent: number; flexible: number }>(sql`
    SELECT t.occurred_on AS date,
      SUM(t.amount_paise) AS spent,
      SUM(CASE WHEN c.nature = 'fixed' THEN 0 ELSE t.amount_paise END) AS flexible
    FROM ${transactions} t
    LEFT JOIN ${categories} c ON c.user_id = t.user_id AND c.id = t.category_id
    WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.type = 'expense'
      AND t.occurred_on BETWEEN ${from} AND ${to}
    GROUP BY t.occurred_on`);
  return rows.map((r) => ({ date: r.date, spentPaise: r.spent, flexiblePaise: r.flexible }));
}

/** Sums per (day, type, category) of live entries dated `from`..`to` — for per-cycle history. */
export async function datedTotalsBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DatedTotal[]> {
  const rows = await db.all<{
    date: string;
    type: DatedTotal["type"];
    category_id: string | null;
    paise: number;
  }>(sql`
    SELECT occurred_on AS date, type, category_id, SUM(amount_paise) AS paise
    FROM ${transactions}
    WHERE user_id = ${userId} AND deleted_at IS NULL
      AND occurred_on BETWEEN ${from} AND ${to}
    GROUP BY occurred_on, type, category_id`);
  return rows.map((r) => ({
    date: r.date,
    type: r.type,
    categoryId: r.category_id,
    paise: r.paise,
  }));
}

/** The user's whole limit history (a handful of rows), for effective-dating several cycles at once. */
export async function budgetHistory(db: Db, userId: string): Promise<Budget[]> {
  return db
    .select({
      id: budgets.id,
      categoryId: budgets.categoryId,
      amountPaise: budgets.amountPaise,
      effectiveFromCycle: budgets.effectiveFromCycle,
    })
    .from(budgets)
    .where(eq(budgets.userId, userId))
    .all();
}
