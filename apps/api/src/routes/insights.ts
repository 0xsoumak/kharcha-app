// /api/insights — the Overview's history charts. D1 aggregates; the maths
// (`buildCycleHistory`, `buildWeekdayRhythm`) lives in @kharcha/shared.
import {
  buildCycleHistory,
  buildWeekdayRhythm,
  cycleFor,
  cycleHistoryQuerySchema,
  cycleQuerySchema,
  shiftCycle,
  type CycleTotal,
  type WeekdayRhythm,
} from "@kharcha/shared";
import { Hono } from "hono";
import {
  budgetHistory,
  dailySpendBetween,
  datedTotalsBetween,
  listCategories,
} from "../data/money";
import { loadSettings, localToday } from "../data/settings";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { queryParams } from "../validate";

/** Weekly rhythm looks back over this many cycles (the chosen one included). */
const RHYTHM_CYCLES = 3;

export const insightsRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /** Spend, invested, cap and (current cycle) forecast for `count` cycles ending at `cycle`. */
  .get("/cycles", queryParams(cycleHistoryQuerySchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const s = await loadSettings(db, userId);
    const { cycle: date, count } = c.req.valid("query");
    const anchor = cycleFor(date, s.cycleStartDay);
    const cycles = Array.from({ length: count }, (_, i) =>
      shiftCycle(anchor, i - (count - 1), s.cycleStartDay),
    );

    const [categories, budgets, rows] = await Promise.all([
      listCategories(db, userId, { archived: true }),
      budgetHistory(db, userId),
      datedTotalsBetween(db, userId, cycles[0]!.start, anchor.end),
    ]);
    const history: CycleTotal[] = buildCycleHistory({
      cycles,
      today: localToday(c.get("now"), s),
      categories,
      budgets,
      rows,
    });
    return c.json(history);
  })

  /** Average day-to-day spend per weekday over the cycle and the two before it, up to today. */
  .get("/weekdays", queryParams(cycleQuerySchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const s = await loadSettings(db, userId);
    const cycle = cycleFor(c.req.valid("query").cycle, s.cycleStartDay);
    const from = shiftCycle(cycle, -(RHYTHM_CYCLES - 1), s.cycleStartDay).start;
    const today = localToday(c.get("now"), s);
    const to = cycle.end < today ? cycle.end : today;

    const daily = to < from ? [] : await dailySpendBetween(db, userId, from, to);
    const rhythm: WeekdayRhythm = buildWeekdayRhythm({ from, to, daily });
    return c.json(rhythm);
  });
