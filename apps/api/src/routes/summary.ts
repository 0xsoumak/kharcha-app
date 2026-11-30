// /api/summary?cycle= — the Overview numbers. D1 does the aggregation (sums
// per type and category, expense per day); `buildSummary` in
// @kharcha/shared turns those few rows into totals, pace and forecast, the
// same maths the mock and tests use.
import { buildSummary, cycleFor, cycleQuerySchema, type CycleSummary } from "@kharcha/shared";
import { Hono } from "hono";
import { dailySpendBetween, limitsFor, listCategories, totalsBetween } from "../data/money";
import { loadSettings, localToday } from "../data/settings";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { queryParams } from "../validate";

export const summaryRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", queryParams(cycleQuerySchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const s = await loadSettings(db, userId);
    const cycle = cycleFor(c.req.valid("query").cycle, s.cycleStartDay);

    const [categories, limits, totals, daily] = await Promise.all([
      // Archived categories still show if they have spend this cycle.
      listCategories(db, userId, { archived: true }),
      limitsFor(db, userId, cycle.start),
      totalsBetween(db, userId, cycle.start, cycle.end),
      dailySpendBetween(db, userId, cycle.start, cycle.end),
    ]);
    const summary: CycleSummary = buildSummary({
      cycle,
      today: localToday(c.get("now"), s),
      categories,
      limits,
      totals,
      daily,
    });
    return c.json(summary);
  });
