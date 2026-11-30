import { describe, expect, it } from "vitest";
import { cycleFor } from "./cycle";
import { cycleSummarySchema } from "./schemas/summary";
import { computeSummary, effectiveBudget, limitStatus } from "./summary";
import type { Budget, Category, Transaction, TxType } from "./types";

const cat = (id: string, kind: Category["kind"], nature: Category["nature"] = "flexible") =>
  ({ id, name: id, kind, nature, emoji: "📦", sort: 0, archivedAt: null }) satisfies Category;

const categories: Category[] = [
  cat("food", "expense"),
  cat("rent", "expense", "fixed"),
  cat("travel", "expense"),
  cat("salary", "income", "fixed"),
  cat("sip", "investment"),
];

let n = 0;
const tx = (
  type: TxType,
  amountPaise: number,
  categoryId: string | null,
  occurredOn: string,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id: `t${++n}`,
  type,
  amountPaise,
  categoryId,
  paymentMethod: "upi",
  note: "",
  occurredOn,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  deletedAt: null,
  ...extra,
});

const budget = (categoryId: string | null, amountPaise: number, from: string): Budget => ({
  id: `b-${categoryId}-${from}`,
  categoryId,
  amountPaise,
  effectiveFromCycle: from,
});

const cycle = cycleFor("2026-11-16", 7); // 7 Nov – 6 Dec, 30 days
const today = "2026-11-16"; // day 10

const transactions = [
  tx("income", 100_000_00, "salary", "2026-11-07"),
  tx("expense", 25_000_00, "rent", "2026-11-07"),
  tx("expense", 4_000_00, "food", "2026-11-08"),
  tx("expense", 5_000_00, "food", "2026-11-12"),
  tx("investment", 10_000_00, "sip", "2026-11-10"),
  // Ignored: deleted, and outside the cycle.
  tx("expense", 99_000_00, "food", "2026-11-09", { deletedAt: "2026-11-09T10:00:00.000Z" }),
  tx("expense", 77_000_00, "food", "2026-11-06"),
];

const budgets = [
  budget(null, 50_000_00, "2026-10-07"),
  budget("food", 10_000_00, "2026-10-07"),
  budget("travel", 5_000_00, "2026-10-07"),
];

const s = computeSummary({ cycle, today, transactions, categories, budgets });

describe("computeSummary", () => {
  it("totals: investments are not spending, but come out of Kept", () => {
    expect(s.spentPaise).toBe(34_000_00);
    expect(s.incomePaise).toBe(100_000_00);
    expect(s.investedPaise).toBe(10_000_00);
    expect(s.keptPaise).toBe(56_000_00);
  });

  it("cap, left, pace and forecast", () => {
    expect(s.capPaise).toBe(50_000_00);
    expect(s.leftPaise).toBe(16_000_00);
    expect(s.capStatus).toBe("ok");
    expect(s.steadyPaiseToday).toBe(16_666_67); // 50,000 × 10/30
    expect(s.aheadOfPacePaise).toBe(34_000_00 - 16_666_67);
    // rent once + 9,000 flexible over 10 days projected to 30
    expect(s.forecastPaise).toBe(25_000_00 + 27_000_00);
  });

  it("per category: near/over first, then by ratio; unspent with a limit stays", () => {
    expect(s.categories.map((c) => [c.category.id, c.status])).toEqual([
      ["food", "near"],
      ["travel", "ok"],
      ["rent", "none"],
    ]);
    expect(s.categories[0]).toMatchObject({
      spentPaise: 9_000_00,
      limitPaise: 10_000_00,
      ratio: 0.9,
    });
  });

  it("investments by where, largest first", () => {
    expect(s.investments.map((i) => [i.category.id, i.paise])).toEqual([["sip", 10_000_00]]);
  });

  it("daily: one row per elapsed day with a running total; fixed spend left out of flexible", () => {
    expect(s.daily).toHaveLength(10);
    expect(s.daily[0]).toEqual({
      date: "2026-11-07",
      spentPaise: 25_000_00,
      flexiblePaise: 0,
      runningPaise: 25_000_00,
    });
    expect(s.daily[1]).toMatchObject({ spentPaise: 4_000_00, flexiblePaise: 4_000_00 });
    expect(s.daily.at(-1)).toMatchObject({ date: "2026-11-16", runningPaise: 34_000_00 });
  });

  it("matches the API schema", () => {
    expect(() => cycleSummarySchema.parse(s)).not.toThrow();
  });

  it("past cycle: forecast is what was spent; no cap means no pace", () => {
    const prev = computeSummary({
      cycle: cycleFor("2026-10-20", 7),
      today,
      transactions,
      categories,
      budgets: [],
    });
    expect(prev.progress.phase).toBe("past");
    expect(prev.spentPaise).toBe(77_000_00);
    expect(prev.forecastPaise).toBe(77_000_00);
    expect(prev.capPaise).toBeNull();
    expect(prev.steadyPaiseToday).toBeNull();
    expect(prev.capStatus).toBe("none");
  });

  it("archived categories show only while they have spending", () => {
    const archived = categories.map((c) =>
      c.id === "travel" || c.id === "food" ? { ...c, archivedAt: "2026-11-01T00:00:00.000Z" } : c,
    );
    const r = computeSummary({ cycle, today, transactions, categories: archived, budgets });
    expect(r.categories.map((c) => c.category.id).sort()).toEqual(["food", "rent"]);
  });
});

describe("effectiveBudget (effective-dated limits)", () => {
  const history = [
    budget("food", 8_000_00, "2026-09-07"),
    budget("food", 10_000_00, "2026-11-07"),
    budget("food", 0, "2027-01-07"), // removed from January on
  ];

  it("uses the latest row starting on or before the cycle", () => {
    expect(effectiveBudget(history, "food", "2026-10-07")?.amountPaise).toBe(8_000_00);
    expect(effectiveBudget(history, "food", "2026-11-07")?.amountPaise).toBe(10_000_00);
    expect(effectiveBudget(history, "food", "2026-12-07")?.amountPaise).toBe(10_000_00);
  });

  it("nothing before the first row, and a 0 row means no limit", () => {
    expect(effectiveBudget(history, "food", "2026-08-07")).toBeUndefined();
    expect(effectiveBudget(history, "food", "2027-01-07")).toBeUndefined();
  });

  it("overall cap (null) is separate from category limits", () => {
    expect(effectiveBudget(history, null, "2026-11-07")).toBeUndefined();
  });

  it("order of rows doesn't matter", () => {
    expect(effectiveBudget([...history].reverse(), "food", "2026-12-07")?.amountPaise).toBe(
      10_000_00,
    );
  });
});

describe("limitStatus", () => {
  it("none / ok / near (≥85%) / over (>100%)", () => {
    expect(limitStatus(100, null)).toBe("none");
    expect(limitStatus(84, 100)).toBe("ok");
    expect(limitStatus(85, 100)).toBe("near");
    expect(limitStatus(100, 100)).toBe("near");
    expect(limitStatus(101, 100)).toBe("over");
  });
});
