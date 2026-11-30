// /api/categories — list, create, edit (rename, emoji, fixed/flexible,
// archive/restore), reorder within a group, and delete while still unused.
// A category with entries is never deleted: it's archived instead.
import { budgets, categories, newId, transactions, type Db } from "@kharcha/db";
import {
  categoryCreateSchema,
  categoryOrderSchema,
  categoryPatchSchema,
  type CategoryKind,
} from "@kharcha/shared";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { iso } from "../auth/session";
import { findCategory, listCategories, toCategory } from "../data/money";
import { conflict, invalid, notFound } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody, queryParams } from "../validate";

const MISSING = "That category isn’t in your list.";

/** Names are unique per user and kind, ignoring case (also a unique index). */
async function assertNameFree(
  db: Db,
  userId: string,
  kind: CategoryKind,
  name: string,
  exceptId?: string,
) {
  const clash = await db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.userId, userId),
        eq(categories.kind, kind),
        sql`lower(${categories.name}) = lower(${name})`,
        exceptId ? ne(categories.id, exceptId) : undefined,
      ),
    )
    .get();
  if (clash) throw conflict(`“${name}” already exists.`, { name: `“${name}” already exists.` });
}

const listQuerySchema = z.object({ archived: z.enum(["include", "exclude"]).default("exclude") });

export const categoryRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /** Active categories in display order; `?archived=include` adds archived ones. */
  .get("/", queryParams(listQuerySchema), async (c) => {
    const { archived } = c.req.valid("query");
    return c.json(
      await listCategories(c.get("db"), c.get("auth").userId, { archived: archived === "include" }),
    );
  })

  .post("/", jsonBody(categoryCreateSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const input = c.req.valid("json");
    await assertNameFree(db, userId, input.kind, input.name);

    const now = iso(c.get("now"));
    const row = await db
      .insert(categories)
      .values({
        ...input,
        id: newId("cat", c.get("now")),
        userId,
        // New categories go to the end.
        sort: sql`(SELECT coalesce(max(sort), -1) + 1 FROM categories WHERE user_id = ${userId})`,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    return c.json(toCategory(row), 201);
  })

  /**
   * Reorder one group: `ids` in their new order. The group keeps the same set
   * of sort slots, so the other groups' positions don't move.
   */
  .put("/order", jsonBody(categoryOrderSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const { ids } = c.req.valid("json");
    const rows = await db
      .select({ id: categories.id, sort: categories.sort })
      .from(categories)
      .where(and(eq(categories.userId, userId), inArray(categories.id, ids)))
      .all();
    if (rows.length !== ids.length) throw notFound(MISSING);

    const slots = rows.map((r) => r.sort).sort((a, b) => a - b);
    const now = iso(c.get("now"));
    const [first, ...rest] = ids.map((id, i) =>
      db
        .update(categories)
        .set({ sort: slots[i]!, updatedAt: now })
        .where(and(eq(categories.userId, userId), eq(categories.id, id))),
    );
    await db.batch([first!, ...rest]);
    return c.json(await listCategories(db, userId, { archived: true }));
  })

  .patch("/:id", jsonBody(categoryPatchSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const id = c.req.param("id");
    const patch = c.req.valid("json");
    const current = await findCategory(db, userId, id);
    if (!current) throw notFound(MISSING);

    if (patch.nature === "fixed" && current.kind !== "expense") {
      throw invalid({ nature: "Only spending categories can be fixed." });
    }
    if (patch.name !== undefined) await assertNameFree(db, userId, current.kind, patch.name, id);

    const now = iso(c.get("now"));
    const row = await db
      .update(categories)
      .set({
        name: patch.name,
        emoji: patch.emoji,
        nature: patch.nature,
        archivedAt:
          patch.archived === undefined
            ? undefined
            : patch.archived
              ? (current.archivedAt ?? now)
              : null,
        updatedAt: now,
      })
      .where(and(eq(categories.userId, userId), eq(categories.id, id)))
      .returning()
      .get();
    if (!row) throw notFound(MISSING);
    return c.json(toCategory(row));
  })

  /** Only for a category nothing uses yet (e.g. a typo). Used ones are archived instead. */
  .delete("/:id", async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const id = c.req.param("id");
    if (!(await findCategory(db, userId, id))) throw notFound(MISSING);

    // Soft-deleted entries count too: they can still be restored.
    const used = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.categoryId, id)))
      .limit(1)
      .get();
    if (used) throw conflict("This category has entries. Archive it instead.");

    // Its limits go with it; the transactions FK refuses the delete if an entry raced in.
    await db.batch([
      db.delete(budgets).where(and(eq(budgets.userId, userId), eq(budgets.categoryId, id))),
      db.delete(categories).where(and(eq(categories.userId, userId), eq(categories.id, id))),
    ]);
    return c.json({ ok: true as const });
  });
