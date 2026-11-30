// /api/export.csv — every live entry, oldest first, as a CSV download.
// Same format as the mock (`toCsv` in @kharcha/shared).
import { categories, transactions } from "@kharcha/db";
import { toCsv } from "@kharcha/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { loadSettings, localToday } from "../data/settings";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";

export const exportRoutes = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  const { userId } = c.get("auth");
  const db = c.get("db");
  const t = transactions;
  const [rows, s] = await Promise.all([
    db
      .select({
        occurredOn: t.occurredOn,
        type: t.type,
        categoryName: categories.name,
        amountPaise: t.amountPaise,
        paymentMethod: t.paymentMethod,
        note: t.note,
      })
      .from(t)
      .leftJoin(categories, and(eq(categories.userId, t.userId), eq(categories.id, t.categoryId)))
      .where(and(eq(t.userId, userId), isNull(t.deletedAt)))
      .orderBy(asc(t.occurredOn), asc(t.createdAt), asc(t.id))
      .all(),
    loadSettings(db, userId),
  ]);

  const filename = `kharcha-${localToday(c.get("now"), s)}.csv`;
  c.header("Content-Type", "text/csv; charset=utf-8");
  c.header("Content-Disposition", `attachment; filename="${filename}"`);
  return c.body(toCsv(rows));
});
