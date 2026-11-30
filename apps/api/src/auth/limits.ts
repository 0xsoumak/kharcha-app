// Counters in `auth_attempts`, keyed by what's limited: `ip:<ip>` for every
// sign-in request, `totp:<email key>` for wrong authenticator/backup codes.
// One upsert per hit, so concurrent requests can't skip the count.
import type { Db } from "@kharcha/db";
import { authAttempts } from "@kharcha/db";
import { eq, sql } from "drizzle-orm";
import { cooldown } from "../errors";
import type { RateLimit } from "./policy";

const iso = (ms: number) => new Date(ms).toISOString();

interface Hit {
  count: number;
  locked_until: string | null;
}

/** Adds one to `key` in the current window (a stale window starts over at 1). */
async function bump(db: Db, key: string, now: number, limit: RateLimit): Promise<Hit> {
  const nowIso = iso(now);
  const windowCutoff = iso(now - limit.windowMs);
  const row = await db.get<Hit>(sql`
    INSERT INTO auth_attempts (key, window_start, count) VALUES (${key}, ${nowIso}, 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN window_start <= ${windowCutoff} THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN window_start <= ${windowCutoff} THEN ${nowIso} ELSE window_start END
    RETURNING count, locked_until`);
  return row;
}

async function lock(db: Db, key: string, now: number, limit: RateLimit): Promise<string> {
  const until = iso(now + limit.cooldownMs);
  await db
    .update(authAttempts)
    .set({ lockedUntil: until, count: 0, windowStart: iso(now) })
    .where(eq(authAttempts.key, key));
  return until;
}

/** Throws a cooldown error while `key` is locked. */
export async function assertNotLocked(db: Db, key: string, now: number, message: string) {
  const row = await db
    .select({ lockedUntil: authAttempts.lockedUntil })
    .from(authAttempts)
    .where(eq(authAttempts.key, key))
    .get();
  if (row?.lockedUntil && row.lockedUntil > iso(now)) throw cooldown(message, row.lockedUntil);
}

/** Counts every request; over the limit → locked for the cooldown. */
export async function throttle(db: Db, key: string, now: number, limit: RateLimit) {
  const message = "Too many sign-in attempts from this network. Try again later.";
  const hit = await bump(db, key, now, limit);
  if (hit.locked_until && hit.locked_until > iso(now)) throw cooldown(message, hit.locked_until);
  if (hit.count > limit.max) throw cooldown(message, await lock(db, key, now, limit));
}

/**
 * Records a failure. Returns attempts left, or throws a cooldown when this
 * one used up the last attempt.
 */
export async function recordFailure(
  db: Db,
  key: string,
  now: number,
  limit: RateLimit,
  message: string,
): Promise<number> {
  const hit = await bump(db, key, now, limit);
  if (hit.count >= limit.max) throw cooldown(message, await lock(db, key, now, limit));
  return limit.max - hit.count;
}

export async function clearAttempts(db: Db, key: string) {
  await db.delete(authAttempts).where(eq(authAttempts.key, key));
}
