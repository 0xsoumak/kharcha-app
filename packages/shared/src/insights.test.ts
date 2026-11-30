import { describe, expect, it } from "vitest";
import { cycleFor, shiftCycle } from "./cycle";
import { buildCycleHistory, buildWeekdayRhythm, mondayIndex } from "./insights";
import type { Category } from "./types";

const rent: Category = {
  id: "rent",
  name: "Rent",
  kind: "expense",
  nature: "fixed",
  emoji: "🏠",
  sort: 1,
  archivedAt: null,
};
const food: Category = { ...rent, id: "food", name: "Food", nature: "flexible", emoji: "🍽️" };

describe("buildWeekdayRhythm", () => {
  it("averages over every day in range, quiet days included", () => {
    // 2026-11-02 is a Monday; two weeks.
    const r = buildWeekdayRhythm({
      from: "2026-11-02",
      to: "2026-11-15",
      daily: [
        { date: "2026-11-02", spentPaise: 900, flexiblePaise: 500 },
        { date: "2026-11-20", spentPaise: 999, flexiblePaise: 999 }, // out of range
      ],
    });
    expect(mondayIndex("2026-11-02")).toBe(0);
    expect(r.days[0]).toEqual({ label: "Mon", longLabel: "Monday", count: 2, avgPaise: 250 });
    expect(r.days.slice(1).every((d) => d.count === 2 && d.avgPaise === 0)).toBe(true);
  });

  it("an empty range has no days and no averages", () => {
    const r = buildWeekdayRhythm({ from: "2026-12-07", to: "2026-11-30", daily: [] });
    expect(r.days.every((d) => d.count === 0 && d.avgPaise === 0)).toBe(true);
  });
});

describe("buildCycleHistory", () => {
  it("buckets day totals into cycles with effective-dated caps; forecast only for the current one", () => {
    const now = cycleFor("2026-11-30", 7);
    const prev = shiftCycle(now, -1, 7);
    const h = buildCycleHistory({
      cycles: [prev, now],
      today: "2026-11-30",
      categories: [rent, food],
      budgets: [
        { id: "b1", categoryId: null, amountPaise: 50_000, effectiveFromCycle: prev.start },
        { id: "b2", categoryId: null, amountPaise: 0, effectiveFromCycle: now.start },
      ],
      rows: [
        { date: "2026-10-07", type: "expense", categoryId: "rent", paise: 30_000 },
        { date: "2026-11-07", type: "expense", categoryId: "rent", paise: 30_000 },
        { date: "2026-11-10", type: "expense", categoryId: "food", paise: 2_400 },
        { date: "2026-11-10", type: "investment", categoryId: "sip", paise: 10_000 },
      ],
    });
    expect(h[0]).toEqual({
      start: prev.start,
      end: prev.end,
      phase: "past",
      spentPaise: 30_000,
      investedPaise: 0,
      capPaise: 50_000,
      forecastPaise: null,
    });
    // Cap removed this cycle; rent once + food at its run-rate (2,400 ÷ 24 days × 30).
    expect(h[1]).toMatchObject({
      phase: "current",
      spentPaise: 32_400,
      investedPaise: 10_000,
      capPaise: null,
      forecastPaise: 30_000 + 3_000,
    });
  });
});
