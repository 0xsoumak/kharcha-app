import { sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

/** Default for `created_at` columns: current UTC time as an ISO string with milliseconds. */
export const nowIso = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** `col IN ('a', 'b')` for CHECK constraints built from the shared constant lists. */
export function inList(col: AnySQLiteColumn, values: readonly string[]): SQL {
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return sql`${col} IN (${sql.raw(list)})`;
}

/** CHECK that a text column holds a `YYYY-MM-DD` date. */
export function isLocalDate(col: AnySQLiteColumn): SQL {
  return sql`${col} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`;
}
