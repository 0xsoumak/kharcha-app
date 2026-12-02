// Runs the real migrations and seed SQL against an in-memory SQLite (Node's
// built-in driver — same engine D1 runs) to prove the seed is valid,
// realistic, and never touches anyone but the dev user.
import {
  computeSummary,
  cycleFor,
  categorySchema,
  budgetSchema,
  transactionSchema,
  type Budget,
  type Category,
  type Transaction,
} from "@kharcha/shared";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { buildDevSeedSql, generateDevData, sqlValue } from "./index";

const MIGRATIONS = join(import.meta.dirname, "../../migrations");
const TODAY = "2026-11-30";
const NOW = "2026-11-30T06:30:00.000Z";

function migratedDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;"); // D1 enforces foreign keys
  for (const f of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  }
  return db;
}

const count = (db: DatabaseSync, table: string, userId: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id = ?`).get(userId) as { n: number })
    .n;

function addProdUser(db: DatabaseSync) {
  db.exec(`
    INSERT INTO users (id, email, is_dev, pin_hash) VALUES ('usr_prod', 'me@example.com', 0, 'hash');
    INSERT INTO settings (user_id) VALUES ('usr_prod');
    INSERT INTO categories (id, user_id, name, kind, emoji) VALUES ('cat_prod_food', 'usr_prod', 'Food & dining', 'expense', '🍽️');
    INSERT INTO transactions (id, user_id, type, amount_paise, category_id, payment_method, occurred_on)
      VALUES ('tx_prod_1', 'usr_prod', 'expense', 45000, 'cat_prod_food', 'upi', '2026-11-29');
    INSERT INTO budgets (id, user_id, category_id, amount_paise, effective_from_cycle)
      VALUES ('bd_prod_1', 'usr_prod', NULL, 5000000, '2026-11-07');
  `);
}

const snapshotProd = (db: DatabaseSync) =>
  ["settings", "categories", "transactions", "budgets"].map((t) =>
    db.prepare(`SELECT * FROM ${t} WHERE user_id = 'usr_prod' ORDER BY 1`).all(),
  );

const data = generateDevData({ today: TODAY });
const seed = (userExists: boolean, d = data) =>
  buildDevSeedSql({ userId: "usr_dev", email: "dev@kharcha.local", userExists, data: d, now: NOW });

describe("dev seed", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = migratedDb();
    addProdUser(db);
  });

  it("creates the dev user and seeds every table", () => {
    db.exec(seed(false));
    const user = db.prepare("SELECT email, is_dev FROM users WHERE id = 'usr_dev'").get();
    expect(user).toEqual({ email: "dev@kharcha.local", is_dev: 1 });
    expect(count(db, "settings", "usr_dev")).toBe(1);
    expect(count(db, "categories", "usr_dev")).toBe(data.categories.length);
    expect(count(db, "transactions", "usr_dev")).toBe(data.transactions.length);
    expect(count(db, "budgets", "usr_dev")).toBe(data.budgets.length);
  });

  it("re-seeding replaces dev data and leaves prod rows untouched", () => {
    const before = snapshotProd(db);
    db.exec(seed(false));
    const other = generateDevData({ today: "2026-12-15", seed: 7 });
    db.exec(seed(true, other));
    expect(count(db, "transactions", "usr_dev")).toBe(other.transactions.length);
    expect(snapshotProd(db)).toEqual(before);
  });

  it("deletes refuse to touch a non-dev user even if handed their id", () => {
    const before = snapshotProd(db);
    const wrong = buildDevSeedSql({
      userId: "usr_prod",
      email: "me@example.com",
      userExists: true,
      data,
      now: NOW,
    });
    // The deletes are no-ops for a non-dev user; the inserts then collide with
    // prod's existing settings row, so the whole script fails loudly.
    expect(() => db.exec(`BEGIN; ${wrong} COMMIT;`)).toThrow();
    db.exec("ROLLBACK");
    expect(snapshotProd(db)).toEqual(before);
  });

  it("keeps the dev user's auth rows (devices) across a reset", () => {
    db.exec(seed(false));
    db.exec(`INSERT INTO devices (id, user_id, token_hash, name, platform, trusted_until, last_seen_at)
             VALUES ('dev_dev_1', 'usr_dev', 'h', 'Laptop', 'web', '2027-05-01', '2026-11-30')`);
    db.exec(seed(true));
    expect(count(db, "devices", "usr_dev")).toBe(1);
  });
});

describe("database rules", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = migratedDb();
    addProdUser(db);
    db.exec(seed(false));
  });

  const tx = (over: Record<string, string | number | null>) => {
    const row = {
      id: "tx_x",
      user_id: "usr_prod",
      type: "expense",
      amount_paise: 100,
      category_id: "cat_prod_food",
      payment_method: "upi",
      occurred_on: "2026-11-30",
      ...over,
    };
    db.exec(
      `INSERT INTO transactions (${Object.keys(row).join(", ")}) VALUES (${Object.values(row)
        .map(sqlValue)
        .join(", ")})`,
    );
  };

  it("accepts a valid row", () => {
    expect(() => tx({})).not.toThrow();
  });

  it("refuses a category that belongs to another user", () => {
    expect(() => tx({ category_id: "cat_dev_food" })).toThrow(/FOREIGN KEY/);
  });

  it("refuses non-positive amounts, unknown types/methods, bad dates", () => {
    expect(() => tx({ amount_paise: 0 })).toThrow(/CHECK/);
    expect(() => tx({ amount_paise: -5 })).toThrow(/CHECK/);
    expect(() => tx({ type: "transfer" })).toThrow(/CHECK/);
    expect(() => tx({ payment_method: "cheque" })).toThrow(/CHECK/);
    expect(() => tx({ occurred_on: "30/11/2026" })).toThrow(/CHECK/);
  });

  it("category names are unique per user and kind, ignoring case", () => {
    const add = (id: string, user: string, name: string, kind = "expense") =>
      db.exec(
        `INSERT INTO categories (id, user_id, name, kind, emoji) VALUES ('${id}', '${user}', '${name}', '${kind}', '📦')`,
      );
    expect(() => add("c1", "usr_prod", "FOOD & DINING")).toThrow(/UNIQUE/);
    expect(() => add("c2", "usr_prod", "Food & dining", "income")).not.toThrow();
    expect(() => add("c3", "usr_dev", "Pets")).not.toThrow(); // other user, own namespace
  });

  it("one limit per category per cycle, including the overall cap", () => {
    const add = (id: string, cat: string | null) =>
      db.exec(
        `INSERT INTO budgets (id, user_id, category_id, amount_paise, effective_from_cycle) VALUES ('${id}', 'usr_prod', ${sqlValue(cat)}, 100, '2026-11-07')`,
      );
    expect(() => add("b1", null)).toThrow(/UNIQUE/); // prod already has a cap for this cycle
    expect(() => add("b2", "cat_prod_food")).not.toThrow();
    expect(() => add("b3", "cat_prod_food")).toThrow(/UNIQUE/);
  });

  it("emails are stored lowercased", () => {
    expect(() =>
      db.exec("INSERT INTO users (id, email) VALUES ('u3', 'Someone@Example.com')"),
    ).toThrow(/CHECK/);
  });

  it("the date index is used for cycle queries", () => {
    const plan = db
      .prepare(
        "EXPLAIN QUERY PLAN SELECT sum(amount_paise) FROM transactions WHERE user_id = ? AND occurred_on BETWEEN ? AND ? AND deleted_at IS NULL",
      )
      .all("usr_dev", "2026-11-07", "2026-12-06") as { detail: string }[];
    expect(plan.map((p) => p.detail).join(" ")).toMatch(/transactions_user_date/);
  });
});

describe("dev data is realistic", () => {
  const cycle = cycleFor(TODAY, data.settings.cycleStartDay);
  const summary = computeSummary({
    cycle,
    today: TODAY,
    transactions: data.transactions,
    categories: data.categories,
    budgets: data.budgets,
  });
  const status = (key: string) =>
    summary.categories.find((c) => c.category.id === `cat_dev_${key}`)?.status;

  it("every row passes the API schemas", () => {
    for (const c of data.categories) categorySchema.parse(c satisfies Category);
    for (const t of data.transactions) transactionSchema.parse(t satisfies Transaction);
    for (const b of data.budgets) budgetSchema.parse(b satisfies Budget);
  });

  it("covers about three past cycles plus the current one", () => {
    const first = data.transactions.map((t) => t.occurredOn).sort()[0]!;
    expect(first).toBe("2026-08-01");
    expect(data.transactions.every((t) => t.occurredOn <= TODAY)).toBe(true);
  });

  it("current cycle has limits under, near and over", () => {
    expect(status("shopping")).toBe("over");
    expect(status("food")).toBe("near");
    expect(summary.categories.filter((c) => c.status === "ok").length).toBeGreaterThan(0);
    expect(summary.capStatus).not.toBe("none");
  });

  it("an effective-dated limit change, an archived category and a soft-deleted entry", () => {
    expect(data.budgets.filter((b) => b.categoryId === "cat_dev_food").length).toBeGreaterThan(1);
    expect(data.categories.some((c) => c.archivedAt)).toBe(true);
    expect(data.transactions.filter((t) => t.deletedAt)).toHaveLength(1);
  });

  it("mixed payment methods and some no-spend days", () => {
    const methods = new Set(data.transactions.map((t) => t.paymentMethod));
    expect([...methods].sort()).toEqual(["bank", "card", "cash", "upi"]);
    const flexDays = summary.daily.filter((d) => d.flexiblePaise === 0);
    expect(flexDays.length).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    expect(generateDevData({ today: TODAY })).toEqual(data);
  });
});
