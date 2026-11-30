// Daily Cron Trigger: purge what's no longer needed, in small batches so no
// single statement does much work (free-tier CPU limit) and a big backlog is
// cleared over several days instead of in one long run.
const DAY = 86_400_000;

export const MAINTENANCE = {
  /** Soft-deleted entries are restorable (Undo) for this long. */
  softDeleteRetentionMs: 30 * DAY,
  /** Auth counters older than this are stale (longest window is 15 min). */
  attemptRetentionMs: DAY,
  batchSize: 500,
  /** Per table per run. */
  maxBatches: 20,
} as const;

export interface MaintenanceResult {
  transactions: number;
  sessions: number;
  challenges: number;
  authAttempts: number;
}

/** Deletes rows matching `where` (by rowid) until none are left or the batch cap is hit. */
async function purge(db: D1Database, table: string, where: string, params: string[]) {
  const { batchSize, maxBatches } = MAINTENANCE;
  const stmt = db
    .prepare(
      `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${where} LIMIT ${batchSize})`,
    )
    .bind(...params);
  let total = 0;
  for (let i = 0; i < maxBatches; i++) {
    const changes = (await stmt.run()).meta.changes ?? 0;
    total += changes;
    if (changes < batchSize) break;
  }
  return total;
}

export async function runMaintenance(db: D1Database, now: number): Promise<MaintenanceResult> {
  const iso = (ms: number) => new Date(ms).toISOString();
  const nowIso = iso(now);
  return {
    transactions: await purge(db, "transactions", "deleted_at IS NOT NULL AND deleted_at < ?", [
      iso(now - MAINTENANCE.softDeleteRetentionMs),
    ]),
    sessions: await purge(
      db,
      "sessions",
      "expires_at < ? OR (idle_expires_at IS NOT NULL AND idle_expires_at < ?)",
      [nowIso, nowIso],
    ),
    challenges: await purge(db, "challenges", "expires_at < ?", [nowIso]),
    authAttempts: await purge(
      db,
      "auth_attempts",
      "window_start < ? AND (locked_until IS NULL OR locked_until < ?)",
      [iso(now - MAINTENANCE.attemptRetentionMs), nowIso],
    ),
  };
}
