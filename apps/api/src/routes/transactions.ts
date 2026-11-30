// /api/transactions — list with filters and cursor pagination, create, edit,
// soft delete (Undo window) and restore. Every query is scoped to the
// signed-in user; another user's ids look exactly like missing ones.
import { categories, newId, transactions, type Db } from "@kharcha/db";
import {
  categoryKindFor,
  cycleFor,
  transactionFiltersSchema,
  transactionInputSchema,
  transactionPatchSchema,
  type Category,
  type LocalDate,
  type NewTransaction,
  type TransactionFilters,
  type TransactionPage,
} from "@kharcha/shared";
import { and, desc, eq, gte, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { iso } from "../auth/session";
import { findCategory, toTransaction } from "../data/money";
import { loadSettings, localToday } from "../data/settings";
import { invalid, notFound } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody, queryParams } from "../validate";

const GONE = "This entry no longer exists.";

/* ---------- cursor: the last row's sort key, (occurred_on, created_at, id) descending ---------- */

const cursorSchema = z.tuple([z.string(), z.string(), z.string()]);

const encodeCursor = (r: { occurredOn: string; createdAt: string; id: string }) =>
  btoa(JSON.stringify([r.occurredOn, r.createdAt, r.id]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function decodeCursor(cursor: string) {
  try {
    const json = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    return cursorSchema.parse(JSON.parse(json));
  } catch {
    throw invalid({ cursor: "That page link is no longer valid." });
  }
}

/** `%` and `_` typed into search are literal, not wildcards. */
const likeContains = (q: string) => `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/** WHERE for a filter set (without the cursor), shared by the page and its totals. */
function filterWhere(userId: string, f: TransactionFilters, startDay: number): SQL {
  const t = transactions;
  const conds: (SQL | undefined)[] = [eq(t.userId, userId), isNull(t.deletedAt)];

  if (f.cycle === "custom") {
    if (f.from) conds.push(gte(t.occurredOn, f.from));
    if (f.to) conds.push(lte(t.occurredOn, f.to));
  } else if (f.cycle !== "all") {
    const c = cycleFor(f.cycle, startDay);
    conds.push(gte(t.occurredOn, c.start), lte(t.occurredOn, c.end));
  }
  if (f.type) conds.push(eq(t.type, f.type));
  if (f.categoryId) conds.push(eq(t.categoryId, f.categoryId));
  if (f.method) conds.push(eq(t.paymentMethod, f.method));
  if (f.minPaise) conds.push(gte(t.amountPaise, f.minPaise));
  if (f.q) {
    const like = likeContains(f.q);
    conds.push(
      or(sql`${t.note} LIKE ${like} ESCAPE '\\'`, sql`${categories.name} LIKE ${like} ESCAPE '\\'`),
    );
  }
  return and(...conds)!;
}

/** The category join used for search; scoped to the same user by the composite key. */
const categoryJoin = and(
  eq(categories.userId, transactions.userId),
  eq(categories.id, transactions.categoryId),
);

async function listPage(
  db: Db,
  userId: string,
  f: TransactionFilters,
  startDay: number,
): Promise<TransactionPage> {
  const where = filterWhere(userId, f, startDay);
  const t = transactions;
  const after = f.cursor
    ? sql`(${t.occurredOn}, ${t.createdAt}, ${t.id}) < (${sql.join(
        decodeCursor(f.cursor).map((v) => sql`${v}`),
        sql`, `,
      )})`
    : undefined;

  const [rows, totals] = await Promise.all([
    db
      .select({ tx: t })
      .from(t)
      .leftJoin(categories, categoryJoin)
      .where(and(where, after))
      .orderBy(desc(t.occurredOn), desc(t.createdAt), desc(t.id))
      .limit(f.limit + 1)
      .all(),
    db
      .select({
        count: sql<number>`count(*)`,
        spentPaise: sql<number>`coalesce(sum(CASE WHEN ${t.type} = 'expense' THEN ${t.amountPaise} END), 0)`,
        incomePaise: sql<number>`coalesce(sum(CASE WHEN ${t.type} = 'income' THEN ${t.amountPaise} END), 0)`,
        investedPaise: sql<number>`coalesce(sum(CASE WHEN ${t.type} = 'investment' THEN ${t.amountPaise} END), 0)`,
      })
      .from(t)
      .leftJoin(categories, categoryJoin)
      .where(where)
      .get(),
  ]);

  const items = rows.slice(0, f.limit).map((r) => toTransaction(r.tx));
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > f.limit && last ? encodeCursor(last) : null,
    totals: totals ?? { count: 0, spentPaise: 0, incomePaise: 0, investedPaise: 0 },
  };
}

/**
 * Checks what needs the database or today's date. `previousCategoryId` lets
 * an edit keep an entry in a category archived since; picking one is refused.
 */
async function assertValidEntry(
  db: Db,
  userId: string,
  entry: NewTransaction,
  today: LocalDate,
  previousCategoryId?: string | null,
) {
  const fields: Record<string, string> = {};
  let category: Category | undefined;
  if (!entry.categoryId) fields.categoryId = "Pick a category.";
  else {
    category = await findCategory(db, userId, entry.categoryId);
    if (!category) fields.categoryId = "Pick a category.";
    else if (category.kind !== categoryKindFor(entry.type)) {
      fields.categoryId = "Pick a category of the right type.";
    } else if (category.archivedAt && category.id !== previousCategoryId) {
      fields.categoryId = "That category is archived. Restore it or pick another.";
    }
  }
  if (entry.occurredOn > today) fields.occurredOn = "Date can’t be in the future.";
  if (Object.keys(fields).length) throw invalid(fields);
}

export const transactionRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get("/", queryParams(transactionFiltersSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const s = await loadSettings(db, userId);
    return c.json(await listPage(db, userId, c.req.valid("query"), s.cycleStartDay));
  })

  .post("/", jsonBody(transactionInputSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const input = c.req.valid("json");
    const s = await loadSettings(db, userId);
    await assertValidEntry(db, userId, input, localToday(c.get("now"), s));

    const now = iso(c.get("now"));
    const row = await db
      .insert(transactions)
      .values({ ...input, id: newId("tx", c.get("now")), userId, createdAt: now, updatedAt: now })
      .returning()
      .get();
    return c.json(toTransaction(row), 201);
  })

  .patch("/:id", jsonBody(transactionPatchSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const id = c.req.param("id");
    const patch = c.req.valid("json");
    const own = and(eq(transactions.id, id), eq(transactions.userId, userId));

    const current = await db
      .select()
      .from(transactions)
      .where(and(own, isNull(transactions.deletedAt)))
      .get();
    if (!current) throw notFound(GONE);

    const next: NewTransaction = { ...toTransaction(current), ...patch };
    const s = await loadSettings(db, userId);
    await assertValidEntry(db, userId, next, localToday(c.get("now"), s), current.categoryId);

    const row = await db
      .update(transactions)
      .set({ ...patch, updatedAt: iso(c.get("now")) })
      .where(and(own, isNull(transactions.deletedAt)))
      .returning()
      .get();
    if (!row) throw notFound(GONE);
    return c.json(toTransaction(row));
  })

  /** Soft delete: the row stays for 30 days so Undo (restore) works. */
  .delete("/:id", async (c) => {
    const { userId } = c.get("auth");
    const row = await c
      .get("db")
      .update(transactions)
      .set({ deletedAt: iso(c.get("now")) })
      .where(
        and(
          eq(transactions.id, c.req.param("id")),
          eq(transactions.userId, userId),
          isNull(transactions.deletedAt),
        ),
      )
      .returning({ id: transactions.id })
      .get();
    if (!row) throw notFound(GONE);
    return c.json({ ok: true as const });
  })

  /** Undo. Restoring a live entry is a no-op; one already purged is gone. */
  .post("/:id/restore", async (c) => {
    const { userId } = c.get("auth");
    const row = await c
      .get("db")
      .update(transactions)
      .set({ deletedAt: null })
      .where(and(eq(transactions.id, c.req.param("id")), eq(transactions.userId, userId)))
      .returning()
      .get();
    if (!row) throw notFound("That entry can’t be restored any more.");
    return c.json(toTransaction(row));
  });
