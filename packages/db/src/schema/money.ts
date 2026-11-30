// Money tables. Amounts are integer paise, always > 0; direction comes from
// `type`. Calendar dates are Asia/Kolkata local `YYYY-MM-DD`; timestamps UTC ISO.
//
// Every row carries user_id, and references to categories are composite
// (user_id, category_id) foreign keys — the database itself refuses a
// transaction or budget pointing at another user's category.
import { CATEGORY_KINDS, CATEGORY_NATURES, PAYMENT_METHODS, TX_TYPES } from "@kharcha/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { users } from "./identity";
import { inList, isLocalDate, nowIso } from "./util";

export const TX_SOURCES = ["manual", "ai"] as const;

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind", { enum: CATEGORY_KINDS }).notNull(),
    nature: text("nature", { enum: CATEGORY_NATURES }).notNull().default("flexible"),
    emoji: text("emoji").notNull(),
    sort: integer("sort").notNull().default(0),
    /** Categories are archived, never deleted once used. */
    archivedAt: text("archived_at"),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
  },
  (t) => [
    unique("categories_user_id").on(t.userId, t.id),
    // Names are unique per user and kind, ignoring case.
    uniqueIndex("categories_user_kind_name").on(t.userId, t.kind, sql`lower(${t.name})`),
    index("categories_user_sort").on(t.userId, t.kind, t.sort),
    check("categories_kind", inList(t.kind, CATEGORY_KINDS)),
    check("categories_nature", inList(t.nature, CATEGORY_NATURES)),
    check("categories_name_length", sql`length(${t.name}) BETWEEN 1 AND 40`),
  ],
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", { enum: TX_TYPES }).notNull(),
    amountPaise: integer("amount_paise").notNull(),
    /** Null only for old entries that never had one; new entries always do. */
    categoryId: text("category_id"),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull(),
    note: text("note").notNull().default(""),
    occurredOn: text("occurred_on").notNull(),
    source: text("source", { enum: TX_SOURCES }).notNull().default("manual"),
    /** What was typed into "Describe it", kept for AI-sourced entries. */
    rawInput: text("raw_input"),
    createdAt: text("created_at").notNull().default(nowIso),
    updatedAt: text("updated_at").notNull().default(nowIso),
    /** Soft delete (powers Undo); purged after 30 days. */
    deletedAt: text("deleted_at"),
  },
  (t) => [
    foreignKey({
      name: "transactions_category_fk",
      columns: [t.userId, t.categoryId],
      foreignColumns: [categories.userId, categories.id],
    }),
    // Lists and cycle sums: live rows by date.
    index("transactions_user_date")
      .on(t.userId, t.occurredOn)
      .where(sql`${t.deletedAt} IS NULL`),
    // Per-category sums and filters.
    index("transactions_user_category_date").on(t.userId, t.categoryId, t.occurredOn),
    // Daily purge of soft-deleted rows.
    index("transactions_deleted")
      .on(t.deletedAt)
      .where(sql`${t.deletedAt} IS NOT NULL`),
    check("transactions_amount_positive", sql`${t.amountPaise} > 0`),
    check("transactions_type", inList(t.type, TX_TYPES)),
    check("transactions_payment_method", inList(t.paymentMethod, PAYMENT_METHODS)),
    check("transactions_source", inList(t.source, TX_SOURCES)),
    check("transactions_occurred_on", isLocalDate(t.occurredOn)),
    check("transactions_note_length", sql`length(${t.note}) <= 200`),
  ],
);

export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null = overall cap. */
    categoryId: text("category_id"),
    /** 0 = limit removed from this cycle on. */
    amountPaise: integer("amount_paise").notNull(),
    /** Start date of the first cycle this limit applies to. */
    effectiveFromCycle: text("effective_from_cycle").notNull(),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    foreignKey({
      name: "budgets_category_fk",
      columns: [t.userId, t.categoryId],
      foreignColumns: [categories.userId, categories.id],
    }),
    // One row per limit per cycle; also serves the effective-dated lookup
    // (latest row with effective_from_cycle <= cycle). Split in two because
    // SQLite treats NULLs as distinct, and the overall cap's category is NULL.
    uniqueIndex("budgets_user_category_cycle")
      .on(t.userId, t.categoryId, t.effectiveFromCycle)
      .where(sql`${t.categoryId} IS NOT NULL`),
    uniqueIndex("budgets_user_cap_cycle")
      .on(t.userId, t.effectiveFromCycle)
      .where(sql`${t.categoryId} IS NULL`),
    check("budgets_amount", sql`${t.amountPaise} >= 0`),
    check("budgets_effective_from", isLocalDate(t.effectiveFromCycle)),
  ],
);
