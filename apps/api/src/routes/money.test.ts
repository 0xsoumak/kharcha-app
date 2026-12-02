// Core API against the real migrations (SQLite D1 shim) and a fake clock.
// The dev user gets the real dev seed (~3 cycles); the prod user starts
// empty — and must never see a single dev row.
import { buildDevSeedSql, generateDevData, type DevData } from "@kharcha/db/seed";
import {
  computeSummary,
  cycleFor,
  shiftCycle,
  type Category,
  type Transaction,
} from "@kharcha/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { runMaintenance } from "../maintenance";
import { setup, type TestUser } from "../test/harness";

const DAY = 86_400_000;
/** START (harness) is 2026-11-30 12:00 IST; cycles are calendar months (the default). */
const TODAY = "2026-11-30";
const CYCLE = "2026-11-01";

let t: ReturnType<typeof setup>;
let prod: TestUser;
let dev: TestUser;
let data: DevData;
let me: ReturnType<ReturnType<typeof setup>["client"]>;
let devWeb: ReturnType<ReturnType<typeof setup>["client"]>;

const live = () => data.transactions.filter((tx) => !tx.deletedAt);
const newestFirst = (a: Transaction, b: Transaction) =>
  b.occurredOn.localeCompare(a.occurredOn) ||
  b.createdAt.localeCompare(a.createdAt) ||
  b.id.localeCompare(a.id);

beforeEach(async () => {
  t = setup();
  prod = await t.createUser("me@example.com");
  dev = await t.createUser("dev@kharcha.local", { isDev: true, pin: "111111" });
  data = generateDevData({ today: TODAY });
  // The seed is one multi-statement script, as wrangler d1 execute runs it.
  await t.env.DB.exec(
    buildDevSeedSql({
      userId: dev.id,
      email: dev.email,
      userExists: true,
      data,
      now: "2026-11-30T00:00:00.000Z",
    }),
  );
  me = t.client();
  devWeb = t.client();
  await me.signIn(prod);
  await devWeb.signIn(dev);
});

async function makeCategory(
  c = me,
  body: Partial<Category> & { name: string } = { name: "Food" },
): Promise<Category> {
  const r = await c.post("/categories", { kind: "expense", emoji: "🍽️", ...body });
  expect(r.status).toBe(201);
  return r.json;
}

async function addEntry(c = me, body: Record<string, unknown>) {
  return c.post("/transactions", {
    type: "expense",
    paymentMethod: "upi",
    occurredOn: TODAY,
    note: "",
    ...body,
  });
}

/* ------------------------------------------------------------------ */

describe("auth and CSRF", () => {
  it("every data endpoint needs a session", async () => {
    const anon = t.client();
    for (const path of [
      "/transactions",
      "/categories",
      `/budgets?cycle=${CYCLE}`,
      `/summary?cycle=${CYCLE}`,
      `/insights/cycles?cycle=${CYCLE}`,
      `/insights/weekdays?cycle=${CYCLE}`,
      "/settings",
      "/export.csv",
    ]) {
      expect((await anon.get(path)).status, path).toBe(401);
    }
  });

  it("mutations need the X-Kharcha header", async () => {
    const cookie = [...me.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await t.app.request(
      "/api/categories",
      {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "x", kind: "expense", emoji: "📦" }),
      },
      t.env,
    );
    expect(r.status).toBe(403);
  });
});

describe("user scoping: prod never sees dev data", () => {
  it("lists, summary, budgets and export are empty for a new prod user", async () => {
    expect((await devWeb.get("/transactions")).json.totals.count).toBe(live().length);

    const list = await me.get("/transactions");
    expect(list.json).toEqual({
      items: [],
      nextCursor: null,
      totals: { count: 0, spentPaise: 0, incomePaise: 0, investedPaise: 0 },
    });
    expect((await me.get("/categories?archived=include")).json).toEqual([]);
    const summary = (await me.get(`/summary?cycle=${CYCLE}`)).json;
    expect(summary).toMatchObject({ spentPaise: 0, incomePaise: 0, capPaise: null });
    expect((await me.get(`/budgets?cycle=${CYCLE}`)).json).toMatchObject({
      capPaise: null,
      rows: [],
    });
    expect((await me.get("/export.csv")).text.trim().split("\r\n")).toHaveLength(1);
  });

  it("dev ids behave like missing ones for prod", async () => {
    const tx = live()[0]!;
    const cat = data.categories.find((c) => c.kind === "expense" && !c.archivedAt)!;

    expect((await me.patch(`/transactions/${tx.id}`, { note: "mine" })).status).toBe(404);
    expect((await me.del(`/transactions/${tx.id}`)).status).toBe(404);
    expect((await me.post(`/transactions/${tx.id}/restore`)).status).toBe(404);
    expect((await me.patch(`/categories/${cat.id}`, { name: "Hijack" })).status).toBe(404);
    expect((await me.del(`/categories/${cat.id}`)).status).toBe(404);
    expect((await me.put("/categories/order", { ids: [cat.id] })).status).toBe(404);

    const borrowed = await addEntry(me, { amountPaise: 100, categoryId: cat.id });
    expect(borrowed.status).toBe(400);
    expect(borrowed.json.error.fields).toHaveProperty("categoryId");
    const limit = await me.put("/budgets", { categoryId: cat.id, amountPaise: 100 });
    expect(limit.status).toBe(400);

    // A filter on a dev category finds nothing for prod.
    expect((await me.get(`/transactions?categoryId=${cat.id}`)).json.totals.count).toBe(0);
    // And dev's rows are untouched.
    expect(t.row<{ note: string }>("SELECT note FROM transactions WHERE id = ?", tx.id).note).toBe(
      tx.note,
    );
  });
});

/* ------------------------------------------------------------------ */

describe("transactions", () => {
  it("creates, edits, soft-deletes and restores an entry", async () => {
    const food = await makeCategory();
    const created = await addEntry(me, { amountPaise: 45_000, categoryId: food.id, note: "Thali" });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      type: "expense",
      amountPaise: 45_000,
      categoryId: food.id,
      note: "Thali",
      occurredOn: TODAY,
      deletedAt: null,
    });
    const id = created.json.id as string;

    t.advance(60_000);
    const edited = await me.patch(`/transactions/${id}`, { amountPaise: 50_000 });
    expect(edited.status).toBe(200);
    expect(edited.json.amountPaise).toBe(50_000);
    expect(edited.json.updatedAt > edited.json.createdAt).toBe(true);

    expect((await me.del(`/transactions/${id}`)).json).toEqual({ ok: true });
    expect((await me.get("/transactions")).json.items).toEqual([]);
    expect((await me.patch(`/transactions/${id}`, { note: "x" })).status).toBe(404);
    expect((await me.del(`/transactions/${id}`)).status).toBe(404);

    const restored = await me.post(`/transactions/${id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.json.deletedAt).toBeNull();
    // Undo twice is harmless.
    expect((await me.post(`/transactions/${id}/restore`)).status).toBe(200);
    expect((await me.get("/transactions")).json.items.map((x: Transaction) => x.id)).toEqual([id]);
  });

  it("enforces amount > 0, a category of the matching kind, and no future dates", async () => {
    const food = await makeCategory();
    const salary = await makeCategory(me, { name: "Salary", kind: "income" });

    const cases: [Record<string, unknown>, string][] = [
      [{ amountPaise: 0, categoryId: food.id }, "amountPaise"],
      [{ amountPaise: -500, categoryId: food.id }, "amountPaise"],
      [{ amountPaise: 12.5, categoryId: food.id }, "amountPaise"],
      [{ amountPaise: 100, categoryId: null }, "categoryId"],
      [{ amountPaise: 100, categoryId: "cat_nope" }, "categoryId"],
      [{ amountPaise: 100, categoryId: salary.id }, "categoryId"],
      [{ amountPaise: 100, categoryId: food.id, occurredOn: "2026-12-01" }, "occurredOn"],
      [{ amountPaise: 100, categoryId: food.id, occurredOn: "2026-02-30" }, "occurredOn"],
    ];
    for (const [body, field] of cases) {
      const r = await addEntry(me, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.json.error.code).toBe("validation");
      expect(r.json.error.fields, JSON.stringify(body)).toHaveProperty(field);
    }

    // Switching type without a matching category is refused.
    const ok = await addEntry(me, { amountPaise: 100, categoryId: food.id });
    const flip = await me.patch(`/transactions/${ok.json.id}`, { type: "income" });
    expect(flip.status).toBe(400);
    expect(flip.json.error.fields).toHaveProperty("categoryId");
    const both = await me.patch(`/transactions/${ok.json.id}`, {
      type: "income",
      categoryId: salary.id,
    });
    expect(both.status).toBe(200);
    expect((await me.patch(`/transactions/${ok.json.id}`, {})).status).toBe(400);
  });

  it("archived categories can't be picked, but existing entries can still be edited", async () => {
    const food = await makeCategory();
    const entry = await addEntry(me, { amountPaise: 100, categoryId: food.id });
    await me.patch(`/categories/${food.id}`, { archived: true });

    const fresh = await addEntry(me, { amountPaise: 100, categoryId: food.id });
    expect(fresh.status).toBe(400);
    expect((await me.patch(`/transactions/${entry.json.id}`, { note: "still fine" })).status).toBe(
      200,
    );
  });

  it("pages through every match exactly once, newest first, with stable totals", async () => {
    const all = live().sort(newestFirst);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const q: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
      const r = await devWeb.get(`/transactions?limit=25${q}`);
      expect(r.status).toBe(200);
      expect(r.json.items.length).toBeLessThanOrEqual(25);
      expect(r.json.totals.count).toBe(all.length);
      seen.push(...r.json.items.map((x: Transaction) => x.id));
      cursor = r.json.nextCursor;
      pages++;
    } while (cursor);

    expect(pages).toBe(Math.ceil(all.length / 25));
    expect(seen).toEqual(all.map((x) => x.id));
    expect((await devWeb.get("/transactions?cursor=garbage")).status).toBe(400);
    expect((await devWeb.get("/transactions?limit=1000")).status).toBe(400);
  });

  it("filters by cycle, custom range, type, category, method, minimum and search", async () => {
    const cycle = cycleFor(CYCLE);
    const prev = shiftCycle(cycle, -1);
    const food = data.categories.find((c) => c.name.toLowerCase().includes("food"))!;
    const byName = new Map(data.categories.map((c) => [c.id, c.name.toLowerCase()]));
    const someNote = live()
      .find((x) => x.note.length > 4)!
      .note.slice(0, 4)
      .toLowerCase();

    const cases: [string, (x: Transaction) => boolean][] = [
      [`cycle=${CYCLE}`, (x) => x.occurredOn >= cycle.start && x.occurredOn <= cycle.end],
      [`cycle=${prev.start}`, (x) => x.occurredOn >= prev.start && x.occurredOn <= prev.end],
      [
        "cycle=custom&from=2026-10-10&to=2026-10-20",
        (x) => x.occurredOn >= "2026-10-10" && x.occurredOn <= "2026-10-20",
      ],
      ["type=income", (x) => x.type === "income"],
      ["type=investment", (x) => x.type === "investment"],
      [`categoryId=${food.id}`, (x) => x.categoryId === food.id],
      ["method=cash", (x) => x.paymentMethod === "cash"],
      ["minPaise=500000", (x) => x.amountPaise >= 500_000],
      [
        `q=${encodeURIComponent(someNote)}`,
        (x) =>
          x.note.toLowerCase().includes(someNote) ||
          !!(x.categoryId && byName.get(x.categoryId)?.includes(someNote)),
      ],
      [
        `q=${encodeURIComponent(food.name.toUpperCase())}&type=expense`,
        (x) => x.type === "expense" && x.categoryId === food.id,
      ],
      ["q=100%25", (x) => x.note.includes("100%")],
    ];
    for (const [query, pred] of cases) {
      const want = live().filter(pred);
      const r = await devWeb.get(`/transactions?${query}&limit=100`);
      expect(r.status, query).toBe(200);
      expect(r.json.totals, query).toEqual({
        count: want.length,
        spentPaise: sum(want.filter((x) => x.type === "expense")),
        incomePaise: sum(want.filter((x) => x.type === "income")),
        investedPaise: sum(want.filter((x) => x.type === "investment")),
      });
      expect(
        r.json.items.map((x: Transaction) => x.id),
        query,
      ).toEqual(
        want
          .sort(newestFirst)
          .slice(0, 100)
          .map((x) => x.id),
      );
    }

    expect((await devWeb.get("/transactions?from=2026-10-01")).status).toBe(400);
    expect(
      (await devWeb.get("/transactions?cycle=custom&from=2026-10-20&to=2026-10-01")).status,
    ).toBe(400);
  });
});

const sum = (xs: Transaction[]) => xs.reduce((s, x) => s + x.amountPaise, 0);

/* ------------------------------------------------------------------ */

describe("summary", () => {
  const sortedCategories = () =>
    [...data.categories].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

  it("matches the shared reference maths for the current and past cycles", async () => {
    for (const start of [CYCLE, "2026-10-01", "2026-09-01", "2026-12-01"]) {
      const r = await devWeb.get(`/summary?cycle=${start}`);
      expect(r.status).toBe(200);
      const want = computeSummary({
        cycle: cycleFor(start),
        today: TODAY,
        transactions: data.transactions,
        categories: sortedCategories(),
        budgets: data.budgets,
      });
      expect(r.json, start).toEqual(want);
    }
  });

  it("any date in a cycle resolves to that cycle", async () => {
    const r = await devWeb.get("/summary?cycle=2026-11-20");
    expect(r.json.cycle).toEqual({ start: CYCLE, end: "2026-11-30", days: 30 });
    expect(r.json.progress).toEqual({ phase: "current", elapsed: 30, ratio: 1 });
    expect(r.json.daily).toHaveLength(30);
  });

  it("totals, kept, pace and forecast from scratch", async () => {
    // Mid-cycle pace needs a cycle that is still running: the engine still takes any
    // start day, so this one runs 7 Nov – 6 Dec (day 24 of 30).
    await me.patch("/settings", { cycleStartDay: 7 });
    const PAYDAY = "2026-11-07";
    const rent = await makeCategory(me, { name: "Rent", nature: "fixed", emoji: "🏠" });
    const food = await makeCategory(me, { name: "Food" });
    const salary = await makeCategory(me, { name: "Salary", kind: "income", emoji: "💼" });
    const sip = await makeCategory(me, { name: "SIP", kind: "investment", emoji: "📈" });
    await me.put("/budgets", { categoryId: null, amountPaise: 3_000_000 });
    await me.put("/budgets", { categoryId: food.id, amountPaise: 600_000 });

    await addEntry(me, { amountPaise: 2_000_000, categoryId: rent.id, occurredOn: "2026-11-07" });
    await addEntry(me, { amountPaise: 240_000, categoryId: food.id, occurredOn: "2026-11-10" });
    await addEntry(me, { amountPaise: 240_000, categoryId: food.id, occurredOn: TODAY });
    await addEntry(me, {
      type: "income",
      amountPaise: 8_000_000,
      categoryId: salary.id,
      occurredOn: "2026-11-07",
      paymentMethod: "bank",
    });
    await addEntry(me, { type: "investment", amountPaise: 1_000_000, categoryId: sip.id });
    const gone = await addEntry(me, { amountPaise: 999_900, categoryId: food.id });
    await me.del(`/transactions/${gone.json.id}`);

    const s = (await me.get(`/summary?cycle=${PAYDAY}`)).json;
    expect(s).toMatchObject({
      spentPaise: 2_480_000,
      incomePaise: 8_000_000,
      investedPaise: 1_000_000,
      keptPaise: 8_000_000 - 2_480_000 - 1_000_000,
      capPaise: 3_000_000,
      leftPaise: 520_000,
      capStatus: "ok",
      steadyPaiseToday: Math.round((3_000_000 * 24) / 30),
      // Rent once + food at its run-rate: 4,800 ÷ 24 days × 30.
      forecastPaise: 2_000_000 + Math.round((480_000 / 24) * 30),
    });
    expect(s.investments).toEqual([{ category: sip, paise: 1_000_000 }]);
    expect(s.categories.find((c: { category: Category }) => c.category.id === food.id)).toEqual({
      category: food,
      spentPaise: 480_000,
      limitPaise: 600_000,
      ratio: 0.8,
      status: "ok",
    });
    expect(s.daily[0]).toEqual({
      date: PAYDAY,
      spentPaise: 2_000_000,
      flexiblePaise: 0,
      runningPaise: 2_000_000,
    });
    expect(s.daily.at(-1)).toEqual({
      date: TODAY,
      spentPaise: 240_000,
      flexiblePaise: 240_000,
      runningPaise: 2_480_000,
    });
  });

  it("rejects a missing or malformed cycle", async () => {
    expect((await me.get("/summary")).status).toBe(400);
    expect((await me.get("/summary?cycle=2026-13-01")).status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */

describe("insights", () => {
  const sortedCategories = () =>
    [...data.categories].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

  it("cycle history matches the summary of each cycle, oldest first", async () => {
    const r = await devWeb.get(`/insights/cycles?cycle=${CYCLE}&count=4`);
    expect(r.status).toBe(200);
    expect(r.json.map((x: { start: string }) => x.start)).toEqual([
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      CYCLE,
    ]);
    for (const row of r.json) {
      const s = computeSummary({
        cycle: cycleFor(row.start),
        today: TODAY,
        transactions: data.transactions,
        categories: sortedCategories(),
        budgets: data.budgets,
      });
      expect(row, row.start).toEqual({
        start: s.cycle.start,
        end: s.cycle.end,
        phase: s.progress.phase,
        spentPaise: s.spentPaise,
        investedPaise: s.investedPaise,
        capPaise: s.capPaise,
        forecastPaise: s.progress.phase === "current" ? s.forecastPaise : null,
      });
    }
    expect(r.json.at(-1).forecastPaise).toBeGreaterThan(0);
    expect((await devWeb.get(`/insights/cycles?cycle=${CYCLE}`)).json).toHaveLength(6);
    expect((await devWeb.get(`/insights/cycles?cycle=${CYCLE}&count=13`)).status).toBe(400);
  });

  it("weekly rhythm averages flexible spend per weekday over three cycles to today", async () => {
    const r = await devWeb.get(`/insights/weekdays?cycle=${CYCLE}`);
    expect(r.status).toBe(200);
    const from = shiftCycle(cycleFor(CYCLE), -2).start;
    expect(r.json).toMatchObject({ from, to: TODAY });
    expect(r.json.days.map((d: { label: string }) => d.label)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);

    const fixed = new Set(data.categories.filter((c) => c.nature === "fixed").map((c) => c.id));
    const sums = new Array<number>(7).fill(0);
    for (const tx of live()) {
      if (tx.type !== "expense" || tx.occurredOn < from || tx.occurredOn > TODAY) continue;
      if (tx.categoryId && fixed.has(tx.categoryId)) continue;
      sums[(new Date(`${tx.occurredOn}T00:00:00Z`).getUTCDay() + 6) % 7]! += tx.amountPaise;
    }
    const days = r.json.days as { avgPaise: number; count: number }[];
    expect(days.reduce((n, d) => n + d.count, 0)).toBe(
      (Date.parse(TODAY) - Date.parse(from)) / DAY + 1,
    );
    days.forEach((d, i) => expect(d.avgPaise, `day ${i}`).toBe(Math.round(sums[i]! / d.count)));
  });

  it("is empty, not an error, for a new user", async () => {
    const h = (await me.get(`/insights/cycles?cycle=${CYCLE}&count=2`)).json;
    expect(h.map((x: { spentPaise: number }) => x.spentPaise)).toEqual([0, 0]);
    const w = (await me.get(`/insights/weekdays?cycle=${CYCLE}`)).json;
    expect(w.days.every((d: { avgPaise: number }) => d.avgPaise === 0)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */

describe("budgets", () => {
  it("are effective-dated: a change applies from the current cycle on, history untouched", async () => {
    const food = await makeCategory();
    const cap = async (cycle: string) => (await me.get(`/budgets?cycle=${cycle}`)).json;

    const set = await me.put("/budgets", { categoryId: null, amountPaise: 5_000_000 });
    expect(set.json).toMatchObject({
      categoryId: null,
      amountPaise: 5_000_000,
      effectiveFromCycle: CYCLE,
    });
    await me.put("/budgets", { categoryId: food.id, amountPaise: 800_000 });
    // Changing it again in the same cycle replaces this cycle's row.
    await me.put("/budgets", { categoryId: null, amountPaise: 4_000_000 });
    expect(
      t.row<{ n: number }>("SELECT count(*) AS n FROM budgets WHERE user_id = ?", prod.id).n,
    ).toBe(2);

    expect((await cap(CYCLE)).capPaise).toBe(4_000_000);
    expect((await cap("2026-10-01")).capPaise).toBeNull(); // before it existed
    expect((await cap("2027-03-01")).capPaise).toBe(4_000_000); // carries forward

    // Next cycle: lower it, then remove the food limit.
    t.advance(10 * DAY);
    await me.signIn(prod);
    await me.put("/budgets", { categoryId: null, amountPaise: 3_500_000 });
    await me.put("/budgets", { categoryId: food.id, amountPaise: null });

    const now = await cap("2026-12-01");
    expect(now.capPaise).toBe(3_500_000);
    expect(now.rows).toEqual([{ category: food, limitPaise: null, spentPaise: 0, status: "none" }]);
    const before = await cap(CYCLE);
    expect(before.capPaise).toBe(4_000_000);
    expect(before.rows[0].limitPaise).toBe(800_000);
    expect(before.allocatedPaise).toBe(800_000);
  });

  it("reports spend and status per category for the cycle", async () => {
    const view = (await devWeb.get(`/budgets?cycle=${CYCLE}`)).json;
    const summary = (await devWeb.get(`/summary?cycle=${CYCLE}`)).json;
    expect(view.spentPaise).toBe(summary.spentPaise);
    expect(view.capPaise).toBe(summary.capPaise);
    for (const c of summary.categories) {
      if (c.category.archivedAt) continue;
      const row = view.rows.find((r: { category: Category }) => r.category.id === c.category.id);
      expect(row).toMatchObject({
        spentPaise: c.spentPaise,
        limitPaise: c.limitPaise,
        status: c.status,
      });
    }
  });

  it("only takes limits on active spending categories", async () => {
    const salary = await makeCategory(me, { name: "Salary", kind: "income" });
    expect((await me.put("/budgets", { categoryId: salary.id, amountPaise: 100 })).status).toBe(
      400,
    );
    expect((await me.put("/budgets", { categoryId: null, amountPaise: 0 })).status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */

describe("categories", () => {
  it("create, rename, archive/restore, with case-insensitive unique names per kind", async () => {
    const food = await makeCategory(me, { name: "  Food   &  dining " });
    expect(food).toMatchObject({
      name: "Food & dining",
      kind: "expense",
      nature: "flexible",
      sort: 0,
    });

    const dup = await me.post("/categories", {
      name: "FOOD & DINING",
      kind: "expense",
      emoji: "🍔",
    });
    expect(dup.status).toBe(409);
    expect(dup.json.error.fields).toHaveProperty("name");
    // Same name, different kind is fine.
    const income = await makeCategory(me, {
      name: "Food & dining",
      kind: "income",
      nature: "fixed",
    });
    expect(income).toMatchObject({ sort: 1, nature: "flexible" });

    expect(
      (await me.patch(`/categories/${food.id}`, { name: "Eating out", emoji: "🍜 x" })).json,
    ).toMatchObject({
      name: "Eating out",
      emoji: "🍜",
    });
    expect((await me.patch(`/categories/${income.id}`, { nature: "fixed" })).status).toBe(400);

    await me.patch(`/categories/${food.id}`, { archived: true });
    expect((await me.get("/categories")).json.map((c: Category) => c.id)).toEqual([income.id]);
    const all = (await me.get("/categories?archived=include")).json;
    expect(all.find((c: Category) => c.id === food.id).archivedAt).toEqual(expect.any(String));
    await me.patch(`/categories/${food.id}`, { archived: false });
    expect((await me.get("/categories")).json).toHaveLength(2);
  });

  it("reorders one group within its own slots", async () => {
    const a = await makeCategory(me, { name: "A" });
    const x = await makeCategory(me, { name: "X", kind: "income" });
    const b = await makeCategory(me, { name: "B" });
    const c = await makeCategory(me, { name: "C" });
    const r = await me.put("/categories/order", { ids: [c.id, a.id, b.id] });
    expect(r.status).toBe(200);
    expect(r.json.map((cat: Category) => [cat.name, cat.sort])).toEqual([
      ["C", 0],
      ["X", 1],
      ["A", 2],
      ["B", 3],
    ]);
    expect(x.sort).toBe(1);
    expect((await me.put("/categories/order", { ids: [a.id, a.id] })).status).toBe(400);
  });

  it("deletes only unused categories; used ones must be archived", async () => {
    const typo = await makeCategory(me, { name: "Fod" });
    await me.put("/budgets", { categoryId: typo.id, amountPaise: 100 });
    expect((await me.del(`/categories/${typo.id}`)).json).toEqual({ ok: true });

    const food = await makeCategory();
    const e = await addEntry(me, { amountPaise: 100, categoryId: food.id });
    await me.del(`/transactions/${e.json.id}`); // still restorable, so still "used"
    const r = await me.del(`/categories/${food.id}`);
    expect(r.status).toBe(409);
    expect((await me.get("/categories")).json.map((c: Category) => c.id)).toEqual([food.id]);
  });
});

/* ------------------------------------------------------------------ */

describe("settings", () => {
  it("get and patch; the cycle start day changes cycle boundaries", async () => {
    expect((await me.get("/settings")).json).toEqual({
      cycleStartDay: 1,
      timezone: "Asia/Kolkata",
      autoLockSeconds: 60,
      hideAmountsDefault: false,
    });
    const r = await me.patch("/settings", {
      cycleStartDay: 7,
      autoLockSeconds: 300,
      hideAmountsDefault: true,
    });
    expect(r.json).toEqual({
      cycleStartDay: 7,
      timezone: "Asia/Kolkata",
      autoLockSeconds: 300,
      hideAmountsDefault: true,
    });
    expect((await me.get("/auth/me")).json.settings.cycleStartDay).toBe(7);
    expect((await me.get(`/summary?cycle=${TODAY}`)).json.cycle).toMatchObject({
      start: "2026-11-07",
      end: "2026-12-06",
    });

    for (const bad of [{ cycleStartDay: 0 }, { autoLockSeconds: 45 }, { timezone: "UTC" }, {}]) {
      expect((await me.patch("/settings", bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("creates the row if a user has none", async () => {
    t.exec("DELETE FROM settings WHERE user_id = ?", prod.id);
    expect((await me.get("/settings")).json.cycleStartDay).toBe(1);
    expect((await me.patch("/settings", { cycleStartDay: 15 })).json.cycleStartDay).toBe(15);
  });
});

/* ------------------------------------------------------------------ */

describe("CSV export", () => {
  it("every live entry, oldest first, with spreadsheet-safe cells", async () => {
    const food = await makeCategory(me, { name: 'Food, "fancy"' });
    await addEntry(me, {
      amountPaise: 12_345,
      categoryId: food.id,
      note: "=HYPERLINK(1)",
      occurredOn: "2026-11-29",
    });
    await addEntry(me, {
      amountPaise: 100,
      categoryId: food.id,
      note: "line\nbreak",
      paymentMethod: "cash",
    });
    const gone = await addEntry(me, { amountPaise: 777, categoryId: food.id });
    await me.del(`/transactions/${gone.json.id}`);

    const r = await me.get("/export.csv");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toMatch(/^text\/csv/);
    expect(r.headers.get("Content-Disposition")).toBe(
      `attachment; filename="kharcha-${TODAY}.csv"`,
    );
    expect(r.text).toBe(
      "Date,Type,Category,Amount (INR),Method,Note\r\n" +
        `2026-11-29,expense,"Food, ""fancy""",123.45,upi,'=HYPERLINK(1)\r\n` +
        `${TODAY},expense,"Food, ""fancy""",1.00,cash,"line\nbreak"\r\n`,
    );
  });

  it("dev export has exactly the dev user's live rows", async () => {
    const lines = (await devWeb.get("/export.csv")).text.trim().split("\r\n");
    expect(lines).toHaveLength(live().length + 1);
  });
});

/* ------------------------------------------------------------------ */

describe("daily maintenance", () => {
  it("purges old soft-deletes, expired sessions/challenges and stale auth counters", async () => {
    const food = await makeCategory();
    const old = await addEntry(me, { amountPaise: 100, categoryId: food.id });
    const recent = await addEntry(me, { amountPaise: 200, categoryId: food.id });
    await me.del(`/transactions/${old.json.id}`);
    t.advance(20 * DAY);
    t.exec(
      "UPDATE transactions SET deleted_at = ? WHERE id = ?",
      new Date(t.clock.now).toISOString(),
      recent.json.id,
    );
    t.exec(
      "INSERT INTO auth_attempts (key, window_start, count) VALUES ('ip:old', '2026-01-01T00:00:00.000Z', 3), ('ip:fresh', ?, 1)",
      new Date(t.clock.now).toISOString(),
    );
    t.advance(11 * DAY);

    const sessionsBefore = t.row<{ n: number }>("SELECT count(*) AS n FROM sessions").n;
    const purged = await runMaintenance(t.env.DB, t.clock.now);
    const cutoff = new Date(t.clock.now - 30 * DAY).toISOString();
    const devOld = data.transactions.filter((x) => x.deletedAt && x.deletedAt < cutoff).length;
    expect(purged.transactions).toBe(1 + devOld);
    expect(purged.sessions).toBe(sessionsBefore); // web sessions are idle-expired by now
    expect(purged.authAttempts).toBeGreaterThanOrEqual(1);

    const { ids } = t.row<{ ids: string }>(
      "SELECT group_concat(id) AS ids FROM transactions WHERE user_id = ?",
      prod.id,
    );
    expect(ids).toBe(recent.json.id);
    expect(t.row("SELECT key FROM auth_attempts WHERE key = 'ip:old'")).toBeUndefined();
    // Dev's own data is untouched apart from its >30-day-old soft deletes.
    expect(
      t.row<{ n: number }>(
        "SELECT count(*) AS n FROM transactions WHERE user_id = ? AND deleted_at IS NULL",
        dev.id,
      ).n,
    ).toBe(live().length);

    // Restore after purge: gone for good.
    await me.signIn(prod);
    expect((await me.post(`/transactions/${old.json.id}/restore`)).status).toBe(404);
  });

  it("deletes in batches and stops at the per-run cap", async () => {
    const food = await makeCategory();
    const insert = t.env.DB.prepare(
      "INSERT INTO transactions (id, user_id, type, amount_paise, category_id, payment_method, occurred_on, deleted_at) VALUES (?, ?, 'expense', 1, ?, 'upi', '2026-01-01', '2026-01-01T00:00:00.000Z')",
    );
    await t.env.DB.batch(
      Array.from({ length: 1_203 }, (_, i) => insert.bind(`tx_old_${i}`, prod.id, food.id)),
    );
    const first = await runMaintenance(t.env.DB, t.clock.now);
    expect(first.transactions).toBe(1_203);
    expect((await runMaintenance(t.env.DB, t.clock.now)).transactions).toBe(0);
  });
});
