// /api/budgets — limits are effective-dated: the limit for a cycle is the
// latest row with effective_from_cycle <= that cycle. Setting a limit writes
// a row starting at the current cycle, so past cycles keep theirs.
import { budgets, newId } from "@kharcha/db";
import {
  budgetSetSchema,
  cycleFor,
  cycleQuerySchema,
  limitStatus,
  type BudgetsView,
} from "@kharcha/shared";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { iso } from "../auth/session";
import { findCategory, limitsFor, listCategories, totalsBetween } from "../data/money";
import { loadSettings, localToday } from "../data/settings";
import { invalid } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody, queryParams } from "../validate";

export const budgetRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /** Every active spending category with its limit and spend for the cycle, plus the overall cap. */
  .get("/", queryParams(cycleQuerySchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const s = await loadSettings(db, userId);
    const cycle = cycleFor(c.req.valid("query").cycle, s.cycleStartDay);

    const [cats, limits, totals] = await Promise.all([
      listCategories(db, userId),
      limitsFor(db, userId, cycle.start),
      totalsBetween(db, userId, cycle.start, cycle.end),
    ]);
    const spentBy = new Map<string | null, number>();
    let spent = 0;
    for (const t of totals) {
      if (t.type !== "expense") continue;
      spent += t.paise;
      spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.paise);
    }
    const limitOf = (id: string | null) => {
      const l = limits.get(id);
      return l ? l : null;
    };

    const rows = cats
      .filter((cat) => cat.kind === "expense")
      .map((category) => {
        const limit = limitOf(category.id);
        const catSpent = spentBy.get(category.id) ?? 0;
        return {
          category,
          limitPaise: limit,
          spentPaise: catSpent,
          status: limitStatus(catSpent, limit),
        };
      });
    const cap = limitOf(null);
    const view: BudgetsView = {
      cycleStart: cycle.start,
      capPaise: cap,
      spentPaise: spent,
      capStatus: limitStatus(spent, cap),
      rows,
      allocatedPaise: rows.reduce((sum, r) => sum + (r.limitPaise ?? 0), 0),
    };
    return c.json(view);
  })

  /** Sets (or with `amountPaise: null`, removes) a limit from the current cycle on. */
  .put("/", jsonBody(budgetSetSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const { categoryId, amountPaise } = c.req.valid("json");

    if (categoryId !== null) {
      const cat = await findCategory(db, userId, categoryId);
      if (!cat || cat.kind !== "expense" || cat.archivedAt) {
        throw invalid({ categoryId: "Limits can only be set on active spending categories." });
      }
    }
    const s = await loadSettings(db, userId);
    const from = cycleFor(localToday(c.get("now"), s), s.cycleStartDay).start;

    // One row per limit per cycle: changing it twice in a cycle replaces this cycle's row.
    const sameCycle = and(
      eq(budgets.userId, userId),
      eq(budgets.effectiveFromCycle, from),
      categoryId === null ? isNull(budgets.categoryId) : eq(budgets.categoryId, categoryId),
    );
    const row = {
      id: newId("bd", c.get("now")),
      userId,
      categoryId,
      amountPaise: amountPaise ?? 0,
      effectiveFromCycle: from,
      createdAt: iso(c.get("now")),
    };
    await db.batch([db.delete(budgets).where(sameCycle), db.insert(budgets).values(row)]);
    return c.json({
      id: row.id,
      categoryId: row.categoryId,
      amountPaise: row.amountPaise,
      effectiveFromCycle: row.effectiveFromCycle,
    });
  });
