import {
  DEFAULT_AUTO_LOCK_SECONDS,
  DEFAULT_CYCLE_START_DAY,
  DEFAULT_TIMEZONE,
} from "@kharcha/shared";
import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "./identity";
import { nowIso } from "./util";

/** One row per user. */
export const settings = sqliteTable(
  "settings",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    cycleStartDay: integer("cycle_start_day").notNull().default(DEFAULT_CYCLE_START_DAY),
    timezone: text("timezone").notNull().default(DEFAULT_TIMEZONE),
    currency: text("currency").notNull().default("INR"),
    autoLockSeconds: integer("auto_lock_seconds").notNull().default(DEFAULT_AUTO_LOCK_SECONDS),
    hideAmountsDefault: integer("hide_amounts_default", { mode: "boolean" })
      .notNull()
      .default(false),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    check("settings_cycle_start_day", sql`${t.cycleStartDay} BETWEEN 1 AND 31`),
    check("settings_auto_lock", sql`${t.autoLockSeconds} >= 0`),
  ],
);
