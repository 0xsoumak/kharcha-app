// The real client against the real Worker app (SQLite D1 shim, fake clock):
// proves the RPC paths, headers and error handling work at runtime, and —
// via expectTypeOf, checked by `tsc` — that response types flow from the
// API's routes with no codegen.
import { setup } from "@kharcha/api/test-harness";
import type { Category, CycleSummary, Settings, Transaction } from "@kharcha/shared";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import { createApi, type Api } from "./api";
import { ApiClientError } from "./client";

let t: ReturnType<typeof setup>;
let api: Api;

beforeEach(async () => {
  t = setup();
  const user = await t.createUser("me@example.com");
  // Sign in with the harness's cookie-keeping client, then reuse its cookies.
  const web = t.client();
  await web.signIn(user);
  api = createApi({
    baseUrl: "http://kharcha.test",
    fetch: async (input, init) => {
      const req = new Request(input, init);
      req.headers.set("Cookie", [...web.jar].map(([k, v]) => `${k}=${v}`).join("; "));
      return t.app.request(req, undefined, t.env);
    },
  });
});

describe("api-client", () => {
  it("types flow from the routes", () => {
    expectTypeOf<Awaited<ReturnType<Api["summary"]>>>().toEqualTypeOf<CycleSummary>();
    expectTypeOf<Awaited<ReturnType<Api["settings"]["get"]>>>().toEqualTypeOf<Settings>();
    expectTypeOf<Awaited<ReturnType<Api["categories"]["create"]>>>().toEqualTypeOf<Category>();
    expectTypeOf<
      Awaited<ReturnType<Api["transactions"]["list"]>>["items"][number]
    >().toEqualTypeOf<Transaction>();
  });

  it("drives the core endpoints end to end", async () => {
    expect(await api.health()).toEqual({ ok: true });
    expect((await api.auth.me()).email).toBe("me@example.com");

    const food = await api.categories.create({ name: "Food", kind: "expense", emoji: "🍽️" });
    const entry = await api.transactions.create({
      type: "expense",
      amountPaise: 45_000,
      categoryId: food.id,
      paymentMethod: "upi",
      occurredOn: "2026-11-30",
    });
    expect(entry.note).toBe("");

    await api.transactions.update(entry.id, { note: "Thali" });
    const page = await api.transactions.list({ cycle: "2026-11-07", q: "thali", limit: 10 });
    expect(page.items.map((x) => x.id)).toEqual([entry.id]);
    expect(page.totals.spentPaise).toBe(45_000);

    await api.budgets.set({ categoryId: null, amountPaise: 1_000_000 });
    expect((await api.budgets.get("2026-11-07")).capPaise).toBe(1_000_000);
    const summary = await api.summary("2026-11-07");
    expect(summary).toMatchObject({ spentPaise: 45_000, capPaise: 1_000_000, leftPaise: 955_000 });

    await api.transactions.remove(entry.id);
    expect((await api.transactions.list()).items).toEqual([]);
    await api.transactions.restore(entry.id);
    expect((await api.transactions.list()).totals.count).toBe(1);

    expect((await api.settings.update({ hideAmountsDefault: true })).hideAmountsDefault).toBe(true);
    expect(await api.exportCsv()).toContain("Food,450.00,upi,Thali");
    expect(await api.categories.list({ archived: true })).toHaveLength(1);

    const history = await api.insights.cycles("2026-11-07", 2);
    expect(history.map((h) => [h.start, h.spentPaise])).toEqual([
      ["2026-10-01", 0],
      ["2026-11-01", 45_000],
    ]);
    expect((await api.insights.weekdays("2026-11-07")).days).toHaveLength(7);
  });

  it("throws ApiClientError with the structured body", async () => {
    const err = await api.transactions
      .create({
        type: "expense",
        amountPaise: 0,
        categoryId: null,
        paymentMethod: "upi",
        occurredOn: "2026-11-30",
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({
      status: 400,
      code: "validation",
      fields: { amountPaise: expect.any(String), categoryId: "Pick a category." },
      requestId: expect.any(String),
    });

    await expect(api.transactions.remove("tx_missing")).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
  });
});
