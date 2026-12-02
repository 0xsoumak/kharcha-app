import { buildSummary, cycleFor, type Category, type CycleSummary } from "@kharcha/shared";
import { describe, expect, it } from "vitest";
import {
  columnPath,
  donutLayout,
  flowLayout,
  heatLevels,
  historyLayout,
  mondayIndex,
  paceLayout,
  spendSlices,
  weekdayLayout,
} from "./index";

const margin = { top: 10, right: 10, bottom: 20, left: 30 };

const cat = (
  id: string,
  nature: Category["nature"] = "flexible",
  kind: Category["kind"] = "expense",
): Category => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  kind,
  nature,
  emoji: "•",
  sort: 0,
  archivedAt: null,
});

function summary(spend: Record<string, number>, income = 0, invested = 0): CycleSummary {
  const cats = [
    cat("rent", "fixed"),
    ...Object.keys(spend)
      .filter((k) => k !== "rent")
      .map((k) => cat(k)),
  ];
  return buildSummary({
    cycle: cycleFor("2026-11-30", 7),
    today: "2026-11-30",
    categories: [
      ...cats,
      cat("salary", "flexible", "income"),
      cat("sip", "flexible", "investment"),
    ],
    limits: new Map(),
    totals: [
      ...Object.entries(spend).map(([categoryId, paise]) => ({
        type: "expense" as const,
        categoryId,
        paise,
      })),
      ...(income ? [{ type: "income" as const, categoryId: "salary", paise: income }] : []),
      ...(invested ? [{ type: "investment" as const, categoryId: "sip", paise: invested }] : []),
    ],
    daily: [],
  });
}

describe("columnPath", () => {
  it("is empty without area and clamps the corner radius", () => {
    expect(columnPath(0, 0, 10, 0)).toBe("");
    expect(columnPath(0, 0, 0, 10)).toBe("");
    expect(columnPath(0, 0, 4, 20, 10)).toBe("M0,20V2Q0,0 2,0H2Q4,0 4,2V20Z");
  });
});

describe("paceLayout", () => {
  const base = { days: 30, width: 330, height: 130, margin };

  it("maps days across the plot and paise up from the baseline", () => {
    const l = paceLayout({ ...base, running: [100, 300, 600], cap: 3000, forecast: null });
    expect(l.x(0)).toBe(margin.left);
    expect(l.x(29)).toBe(330 - margin.right);
    expect(l.y(0)).toBe(130 - margin.bottom);
    expect(l.y(3000)).toBeLessThan(l.y(600));
    // Domain covers the cap (and is "nice").
    expect(l.ticks.at(-1)).toBeGreaterThanOrEqual(3000);
    expect(l.spentPath.startsWith(`M${margin.left},`)).toBe(true);
  });

  it("steady pace is the cap spread evenly; none without a cap", () => {
    const l = paceLayout({ ...base, running: [], cap: 3000, forecast: null });
    expect(l.steadyAt(0)).toBe(100);
    expect(l.steadyAt(29)).toBe(3000);
    expect(paceLayout({ ...base, running: [], cap: null, forecast: null }).steadyAt(5)).toBeNull();
  });

  it("finds the nearest day for a pointer and never draws below zero", () => {
    const l = paceLayout({ ...base, running: [0, 0], cap: null, forecast: 500 });
    expect(l.indexAt(l.x(12) + 2)).toBe(12);
    expect(l.y(-50)).toBe(l.y(0));
    expect(l.ticks.at(-1)).toBeGreaterThanOrEqual(500);
  });
});

describe("weekdayLayout", () => {
  it("seven columns, the tallest reaching the top, empty days drawing nothing", () => {
    const l = weekdayLayout([0, 10, 20, 70, 0, 50, 30], 310, 120, margin);
    expect(l.bars).toHaveLength(7);
    expect(l.bars[0]).toBe("");
    expect(l.bars[3]).not.toBe("");
    expect(l.center(0)).toBeLessThan(l.center(6));
    expect(l.indexAt(l.center(4))).toBe(4);
  });

  it("all zeros is a flat chart, not NaN", () => {
    const l = weekdayLayout(new Array(7).fill(0), 310, 120, margin);
    expect(l.bars.every((b) => b === "")).toBe(true);
    expect(Number.isFinite(l.base)).toBe(true);
  });
});

describe("donutLayout", () => {
  const o = { radius: 80, thickness: 20, gap: 4, cornerRadius: 4, grow: 4 };

  it("one slice per value, in order, with a larger focused path", () => {
    const d = donutLayout([3, 1, 1], o);
    expect(d).toHaveLength(3);
    for (const s of d) {
      expect(s.path).toMatch(/^M/);
      expect(s.focusedPath).not.toBe(s.path);
    }
  });

  it("a single value is a full ring without gaps", () => {
    const [ring] = donutLayout([5], o);
    expect(ring!.path).toMatch(/^M/);
    expect(donutLayout([], o)).toEqual([]);
  });
});

describe("heatLevels", () => {
  it("0 for no spend, quartiles 1–4 for the rest", () => {
    const level = heatLevels([0, 10, 20, 30, 40, 1000]);
    expect(level(0)).toBe(0);
    expect(level(10)).toBe(1);
    expect(level(1000)).toBe(4);
    expect(heatLevels([0, 0])(50)).toBe(0);
  });

  it("mondayIndex: Monday 0 … Sunday 6", () => {
    expect(mondayIndex("2026-11-30")).toBe(0);
    expect(mondayIndex("2026-11-29")).toBe(6);
  });
});

describe("spendSlices", () => {
  it("largest first, small ones folded into Everything else", () => {
    const { slices, total } = spendSlices(
      summary({ rent: 6000, food: 3000, fuel: 500, tea: 100, pens: 50 }),
      3,
    );
    expect(total).toBe(9650);
    expect(slices.map((s) => s.key)).toEqual(["rent", "food", "fuel", "rest"]);
    expect(slices.at(-1)).toMatchObject({ name: "Everything else (2)", paise: 150, slot: null });
    expect(slices.reduce((t, s) => t + s.share, 0)).toBeCloseTo(1);
  });

  it("a single leftover keeps its own name; no spend means no slices", () => {
    const { slices } = spendSlices(summary({ rent: 6000, food: 3000, tea: 100 }), 2);
    expect(slices.at(-1)).toMatchObject({ key: "rest", name: "Tea", paise: 100 });
    expect(spendSlices(summary({}))).toEqual({ slices: [], total: 0 });
  });
});

describe("historyLayout", () => {
  it("shared scale, average of finished cycles, forecast only when ahead", () => {
    const h = historyLayout([
      { spent: 4000, cap: 5000, forecast: null },
      { spent: 6000, cap: 5000, forecast: null },
      { spent: 2000, cap: 5000, forecast: 7000 },
    ]);
    expect(h.average).toBe(5000);
    expect(h.rows[1]!.spentAt).toBeGreaterThan(h.rows[0]!.spentAt);
    expect(h.rows[2]!.forecastAt).toBeGreaterThan(h.rows[2]!.spentAt);
    expect(h.rows.every((r) => r.spentAt <= 100 && (r.capAt ?? 0) <= 100)).toBe(true);
    expect(historyLayout([{ spent: 10, cap: null, forecast: 5 }]).rows[0]!.forecastAt).toBeNull();
    expect(historyLayout([{ spent: 0, cap: null, forecast: null }]).average).toBeNull();
  });
});

describe("flowLayout", () => {
  const o = {
    width: 600,
    labelGutter: 160,
    nodeWidth: 10,
    nodePadding: 8,
    plotHeight: 240,
    midLabel: 36,
    leafLabel: 28,
  };

  it("income splits into fixed, everyday, invested and kept; money is conserved", () => {
    const l = flowLayout(summary({ rent: 20_000, food: 8_000, fuel: 2_000 }, 50_000, 10_000), o)!;
    expect(l).toMatchObject({
      income: 50_000,
      spent: 30_000,
      invested: 10_000,
      kept: 10_000,
      shortfall: 0,
    });
    const byId = new Map(l.nodes.map((n) => [n.id, n]));
    expect(byId.get("fixed")!.paise).toBe(20_000);
    expect(byId.get("everyday")!.paise).toBe(10_000);
    expect(byId.get("kept")!.paise).toBe(10_000);
    const out = l.links.filter((k) => k.source === "income").reduce((t, k) => t + k.width, 0);
    const income = byId.get("income")!;
    expect(out).toBeCloseTo(income.y1 - income.y0, 0);
    // Labels never overlap within a column.
    for (const col of [1, 2] as const) {
      const ys = l.nodes.filter((n) => n.col === col).sort((a, b) => a.y0 - b.y0);
      ys.slice(1).forEach((n, i) => expect(n.y0).toBeGreaterThanOrEqual(ys[i]!.y1));
    }
    expect(l.links.every((k) => k.path.startsWith("M"))).toBe(true);
  });

  it("spending more than income draws from savings", () => {
    const l = flowLayout(summary({ food: 12_000 }, 10_000), o)!;
    expect(l.shortfall).toBe(2_000);
    expect(l.nodes.some((n) => n.kind === "savings")).toBe(true);
    expect(l.nodes.some((n) => n.kind === "kept")).toBe(false);
  });

  it("nothing to draw → null", () => {
    expect(flowLayout(summary({}), o)).toBeNull();
    expect(flowLayout(summary({ food: 100 }), { ...o, width: 0 })).toBeNull();
  });
});

describe("a new user with no entries", () => {
  // Any NaN or Infinity in a layout ends up as a broken SVG attribute.
  const finite = (value: unknown): boolean =>
    typeof value === "number"
      ? Number.isFinite(value)
      : typeof value === "string"
        ? !/NaN|Infinity/.test(value)
        : Array.isArray(value)
          ? value.every(finite)
          : value && typeof value === "object"
            ? Object.values(value).every(finite)
            : true;

  it("pace draws without NaN: first day, no cap, nothing spent", () => {
    for (const cap of [null, 0, 50_000]) {
      const l = paceLayout({
        running: [0],
        days: 30,
        cap,
        forecast: null,
        width: 600,
        height: 240,
        margin,
      });
      expect(finite(l)).toBe(true);
    }
  });

  it("history draws without NaN: one empty cycle, with and without a cap", () => {
    for (const cap of [null, 0]) {
      expect(finite(historyLayout([{ spent: 0, cap, forecast: null }]))).toBe(true);
    }
    expect(finite(historyLayout([]))).toBe(true);
  });
});
