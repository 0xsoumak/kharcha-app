// Identity and security tables. Secrets are never stored in the clear:
// PIN = HMAC(PIN_PEPPER, user_id ‖ pin), tokens = HMAC(TOKEN_HMAC_KEY, token),
// TOTP secret = AES-GCM(TOTP_ENC_KEY). See architecture.md §9.
import { DEVICE_PLATFORMS } from "@kharcha/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { inList, nowIso } from "./util";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** Lowercased; unique across the whole database. */
    email: text("email").notNull().unique(),
    /** Dev user: dummy data, DEV badge, re-seedable. Never mixed with real data. */
    isDev: integer("is_dev", { mode: "boolean" }).notNull().default(false),
    /** Null until set by `pnpm kharcha:create-user`. */
    pinHash: text("pin_hash"),
    totpSecretEnc: text("totp_secret_enc"),
    /** Last accepted TOTP time step — a code can't be replayed. */
    totpLastStep: integer("totp_last_step"),
    pinFailures: integer("pin_failures").notNull().default(0),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [check("users_email_lower", sql`${t.email} = lower(${t.email})`)],
);

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** e.g. "Pixel 8", "Firefox on Windows". */
    name: text("name").notNull(),
    platform: text("platform", { enum: DEVICE_PLATFORMS }).notNull(),
    trustedUntil: text("trusted_until").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    index("devices_user").on(t.userId),
    // Lets sessions reference (user_id, device_id) so a session can't point at another user's device.
    unique("devices_user_id").on(t.userId, t.id),
    check("devices_platform", inList(t.platform, DEVICE_PLATFORMS)),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** Absolute expiry (web 12 h, Android 30 days). */
    expiresAt: text("expires_at").notNull(),
    /** Web only: pushed forward on use, 30 min idle. */
    idleExpiresAt: text("idle_expires_at"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    foreignKey({
      name: "sessions_device_fk",
      columns: [t.userId, t.deviceId],
      foreignColumns: [devices.userId, devices.id],
    }).onDelete("cascade"),
    index("sessions_user").on(t.userId),
    index("sessions_device").on(t.deviceId),
    index("sessions_expires").on(t.expiresAt),
  ],
);

export const backupCodes = sqliteTable(
  "backup_codes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: text("used_at"),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [index("backup_codes_user").on(t.userId), unique("backup_codes_hash").on(t.codeHash)],
);

export const CHALLENGE_PURPOSES = ["signin", "reset"] as const;

/**
 * Short-lived proof that an authenticator (or backup) code was just accepted,
 * redeemed once at the PIN step. Stored so it can be single-use and killed by
 * a PIN lockout. Only HMAC(TOKEN_HMAC_KEY, token) is kept.
 */
export const challenges = sqliteTable(
  "challenges",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** signin → PIN step; reset → set a new PIN (Forgot PIN). */
    purpose: text("purpose", { enum: CHALLENGE_PURPOSES }).notNull(),
    /** Came from a backup code: the client must re-link an authenticator after sign-in. */
    relink: integer("relink", { mode: "boolean" }).notNull().default(false),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull().default(nowIso),
  },
  (t) => [
    index("challenges_user").on(t.userId),
    index("challenges_expires").on(t.expiresAt),
    check("challenges_purpose", inList(t.purpose, CHALLENGE_PURPOSES)),
  ],
);

/**
 * Rate-limit counters. Keyed by what's being limited — `ip:<ip>` for sign-in
 * requests, `totp:<HMAC of the email>` for wrong authenticator/backup codes
 * (so unknown emails behave the same) — hence no user_id column. Wrong PINs
 * are counted in `users.pin_failures`. Holds no user data; purged daily.
 */
export const authAttempts = sqliteTable(
  "auth_attempts",
  {
    key: text("key").notNull(),
    windowStart: text("window_start").notNull(),
    count: integer("count").notNull().default(0),
    lockedUntil: text("locked_until"),
  },
  (t) => [primaryKey({ columns: [t.key] }), index("auth_attempts_window").on(t.windowStart)],
);
