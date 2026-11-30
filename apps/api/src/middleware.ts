import { createDb, devices, sessions, users } from "@kharcha/db";
import { and, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { hashToken } from "./auth/credentials";
import { POLICY } from "./auth/policy";
import { clearSessionCookie, iso, presentedSessionToken } from "./auth/session";
import { authError, HttpError } from "./errors";
import type { AppEnv } from "./types";

/** Per-request setup: one clock reading, a request id, the Drizzle client. */
export const requestContext = (clock: () => number) =>
  createMiddleware<AppEnv>(async (c, next) => {
    c.set("now", clock());
    c.set("requestId", c.req.header("cf-ray") ?? crypto.randomUUID());
    c.set("db", createDb(c.env.DB));
    await next();
    // Nothing under /api is cacheable: it's either personal or auth.
    c.header("Cache-Control", "no-store");
  });

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence on top of SameSite=Strict: mutating requests must carry
 * `X-Kharcha: 1`. A cross-site form can't set custom headers, and a
 * cross-site fetch that does would need CORS, which this API never grants.
 */
export const csrf = createMiddleware<AppEnv>(async (c, next) => {
  if (!SAFE_METHODS.has(c.req.method) && c.req.header("X-Kharcha") !== "1") {
    throw new HttpError(403, "forbidden", "Missing the X-Kharcha header.");
  }
  await next();
});

/**
 * Resolves the session and scopes the request to its user (`c.var.auth`).
 * Web sessions slide their 30-minute idle deadline; device trust is
 * refreshed at most hourly.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = presentedSessionToken(c);
  if (!token) throw authError("expired", "Please sign in.");

  const db = c.get("db");
  const now = c.get("now");
  const nowIso = iso(now);
  const row = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      idleExpiresAt: sessions.idleExpiresAt,
      userId: users.id,
      email: users.email,
      isDev: users.isDev,
      deviceId: devices.id,
      platform: devices.platform,
      revokedAt: devices.revokedAt,
      lastSeenAt: devices.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(devices, and(eq(devices.userId, sessions.userId), eq(devices.id, sessions.deviceId)))
    .where(eq(sessions.tokenHash, await hashToken(c.env.TOKEN_HMAC_KEY, token)))
    .get();

  const alive =
    row &&
    !row.revokedAt &&
    row.expiresAt > nowIso &&
    (row.idleExpiresAt === null || row.idleExpiresAt > nowIso);
  if (!alive) {
    if (row) await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    clearSessionCookie(c);
    throw authError("expired", "Your session ended. Enter your PIN to continue.");
  }

  const writes = [];
  if (row.idleExpiresAt !== null) {
    const idle = Math.min(now + POLICY.web.idleMs, Date.parse(row.expiresAt));
    if (idle - Date.parse(row.idleExpiresAt) >= POLICY.web.idleRefreshMs) {
      writes.push(
        db
          .update(sessions)
          .set({ idleExpiresAt: iso(idle) })
          .where(eq(sessions.id, row.sessionId)),
      );
    }
  }
  if (now - Date.parse(row.lastSeenAt) >= POLICY.deviceRefreshMs) {
    writes.push(
      db
        .update(devices)
        .set({ lastSeenAt: nowIso, trustedUntil: iso(now + POLICY.deviceTrustMs) })
        .where(eq(devices.id, row.deviceId)),
    );
  }
  const [first, ...rest] = writes;
  if (first) await db.batch([first, ...rest]);

  c.set("auth", {
    userId: row.userId,
    email: row.email,
    isDev: row.isDev,
    sessionId: row.sessionId,
    deviceId: row.deviceId,
    platform: row.platform,
  });
  await next();
});
