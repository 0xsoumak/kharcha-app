// Test-only D1 binding over Node's built-in SQLite (the engine D1 runs),
// with the real migrations applied. Implements just the parts of the D1 API
// that Drizzle's d1 driver and the app use: prepare/bind/all/run/raw/first
// and batch (in one transaction, like D1).
//
// Why not the Workers Vitest pool: @cloudflare/vitest-pool-workers only
// supports Vitest 4, and this repo is on Vitest 5.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const MIGRATIONS = join(import.meta.dirname, "../../../../packages/db/migrations");

type Value = SQLInputValue | boolean | undefined;
const toSqlite = (v: Value): SQLInputValue =>
  v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v;

class Statement {
  private readonly db: DatabaseSync;
  readonly sql: string;
  private readonly params: SQLInputValue[];

  constructor(db: DatabaseSync, sql: string, params: SQLInputValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...values: Value[]) {
    return new Statement(this.db, this.sql, values.map(toSqlite));
  }

  private stmt() {
    return this.db.prepare(this.sql);
  }

  async all<T = Record<string, unknown>>() {
    const results = this.stmt().all(...this.params) as T[];
    return { results, success: true, meta: { changes: 0 } };
  }

  async run() {
    const s = this.stmt();
    // Statements with RETURNING produce rows; run() would discard them.
    if (/\breturning\b/i.test(this.sql)) {
      const results = s.all(...this.params);
      return { results, success: true, meta: { changes: results.length } };
    }
    const r = s.run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }

  async raw<T = unknown[]>() {
    const s = this.stmt();
    s.setReturnArrays(true);
    return s.all(...this.params) as T[];
  }

  async first<T = Record<string, unknown>>(column?: string) {
    const row = this.stmt().get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
}

export interface TestD1 {
  binding: D1Database;
  sqlite: DatabaseSync;
}

export function createTestD1(): TestD1 {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const f of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  }

  const binding = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    async batch(stmts: Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return { binding: binding as unknown as D1Database, sqlite };
}
