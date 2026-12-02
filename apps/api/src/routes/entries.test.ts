// "Describe it" (POST /entries/parse) with a fake Workers AI binding: the AI's
// answer is used only where it checks out, and the rule-based parser answers
// whenever the AI is missing, slow, broken or makes things up.
import type { Category } from "@kharcha/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiBinding } from "../data/describe";
import { setup } from "../test/harness";

/** START (harness) is 2026-11-30 (Monday) in IST. */
const TODAY = "2026-11-30";

let t: ReturnType<typeof setup>;
let me: ReturnType<ReturnType<typeof setup>["client"]>;
let food: Category;
let fuel: Category;
let salary: Category;

/** A fake binding answering like Workers AI's chat models. */
const replying = (reply: unknown): AiBinding & { run: ReturnType<typeof vi.fn> } => ({
  run: vi.fn(async () => ({
    choices: [{ message: { content: typeof reply === "string" ? reply : JSON.stringify(reply) } }],
  })),
});

const parse = (text: string) => me.post("/entries/parse", { text });

beforeEach(async () => {
  t = setup();
  const u = await t.createUser("me@example.com");
  me = t.client();
  await me.signIn(u);
  const add = async (name: string, kind: string) =>
    (await me.post("/categories", { name, kind, emoji: "🍜" })).json as Category;
  food = await add("Food", "expense");
  fuel = await add("Fuel", "expense");
  salary = await add("Salary", "income");
});

describe("POST /entries/parse", () => {
  it("uses the AI's draft, with the user's categories offered and thinking off", async () => {
    const ai = replying({
      type: "expense",
      amountRupees: 450.5,
      categoryId: food.id,
      paymentMethod: "upi",
      date: "2026-11-29",
      note: "Swiggy dinner",
    });
    t.env.AI = ai;

    const r = await parse("swiggy dinner 450.50 yesterday gpay");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({
      type: "expense",
      amountPaise: 45050,
      categoryId: food.id,
      paymentMethod: "upi",
      occurredOn: "2026-11-29",
      note: "Swiggy dinner",
      source: "ai",
    });

    const [, input] = ai.run.mock.calls[0]!;
    expect(input.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(input.messages[0].content).toContain(`Today is Monday, ${TODAY}.`);
    expect(input.messages[0].content).toContain(`${fuel.id}: Fuel (expense)`);
    expect(input.response_format.json_schema.schema.properties.categoryId.enum).toEqual([
      food.id,
      fuel.id,
      salary.id,
      null,
    ]);
  });

  it("drops what doesn't check out and keeps the rules' answer for those fields", async () => {
    t.env.AI = replying({
      type: "expense",
      amountRupees: -5, // nonsense
      categoryId: salary.id, // wrong kind for an expense
      paymentMethod: null,
      date: "2026-12-25", // future
      note: "",
    });

    const r = await parse("petrol 1200 cash");
    expect(r.json).toMatchObject({
      type: "expense",
      amountPaise: 120000, // from the rules
      categoryId: null, // "petrol" doesn't name the Fuel category; never guessed
      paymentMethod: "cash",
      occurredOn: null,
      source: "ai",
    });
  });

  it("rejects a category id that isn't the user's", async () => {
    t.env.AI = replying({
      type: "expense",
      amountRupees: 300,
      categoryId: "cat_someone_else",
      paymentMethod: null,
      date: null,
      note: "Lunch",
    });
    expect((await parse("food 300")).json).toMatchObject({ categoryId: food.id });
  });

  it("falls back to the rules when the AI fails, times out or returns junk", async () => {
    const expected = {
      type: "income",
      amountPaise: 8_500_000,
      categoryId: salary.id,
      source: "rules",
    };

    t.env.AI = { run: vi.fn(async () => Promise.reject(new Error("capacity"))) };
    expect((await parse("got salary 85000")).json).toMatchObject(expected);

    t.env.AI = replying("not json");
    expect((await parse("got salary 85000")).json).toMatchObject(expected);

    t.env.AI = replying({ type: "expense" }); // missing fields
    expect((await parse("got salary 85000")).json).toMatchObject(expected);

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const hung = { run: vi.fn(() => new Promise(() => {})) }; // never answers
      t.env.AI = hung;
      const pending = parse("got salary 85000");
      // The timeout starts when the model is called, after the database reads.
      while (hung.run.mock.calls.length === 0) await new Promise((r) => setImmediate(r));
      await vi.advanceTimersByTimeAsync(8_000);
      expect((await pending).json).toMatchObject(expected);
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers with the rules when there's no AI binding", async () => {
    delete t.env.AI;
    expect((await parse("food 300")).json).toMatchObject({
      amountPaise: 30000,
      categoryId: food.id,
      source: "rules",
    });
  });

  it("validates the text and needs a session", async () => {
    expect((await parse("   ")).status).toBe(400);
    expect((await parse("x".repeat(301))).status).toBe(400);
    expect((await t.client().post("/entries/parse", { text: "dinner 300" })).status).toBe(401);
  });
});

describe("saving an AI-filled entry", () => {
  it("stores source and the typed text", async () => {
    const r = await me.post("/transactions", {
      type: "expense",
      amountPaise: 45000,
      categoryId: food.id,
      paymentMethod: "upi",
      occurredOn: TODAY,
      source: "ai",
      rawInput: "swiggy 450 upi",
    });
    expect(r.status).toBe(201);
    expect(t.row("SELECT source, raw_input FROM transactions WHERE id = ?", r.json.id)).toEqual({
      source: "ai",
      raw_input: "swiggy 450 upi",
    });

    const plain = await me.post("/transactions", {
      type: "expense",
      amountPaise: 100,
      categoryId: food.id,
      paymentMethod: "cash",
      occurredOn: TODAY,
    });
    expect(t.row("SELECT source, raw_input FROM transactions WHERE id = ?", plain.json.id)).toEqual(
      {
        source: "manual",
        raw_input: null,
      },
    );
  });
});
