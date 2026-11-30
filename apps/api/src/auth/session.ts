// Devices, sessions and challenges: everything that turns a passed check
// into a signed-in client, and back.
//
// Web: two HttpOnly cookies scoped to /api — `kh_session` and one device
// cookie per user (`kh_dv_<email key>`, so the dev and prod users can both
// stay trusted in the same browser). Android: the same tokens, returned in the
// body and sent back as `Authorization: Bearer` and `X-Kharcha-Device`.
import { challenges, devices, newId, sessions, users, type Db } from "@kharcha/db";
import type { AuthPurpose, DevicePlatform } from "@kharcha/shared";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";
import { and, eq, isNull } from "drizzle-orm";
import type { AppEnv } from "../types";
import { emailKey, hashToken } from "./credentials";
import { randomToken } from "./crypto";
import { POLICY } from "./policy";

type C = Context<AppEnv>;

export const iso = (ms: number) => new Date(ms).toISOString();

export const SESSION_COOKIE = "kh_session";
export const DEVICE_HEADER = "X-Kharcha-Device";

const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "Strict",
  path: "/api",
};

export const deviceCookieName = async (c: C, email: string) =>
  `kh_dv_${await emailKey(c.env.TOKEN_HMAC_KEY, email)}`;

/* ---------- users ---------- */

export async function findUserByEmail(db: Db, email: string) {
  return db.select().from(users).where(eq(users.email, email)).get();
}
export type UserRow = typeof users.$inferSelect;

/* ---------- devices ---------- */

export type DeviceRow = typeof devices.$inferSelect;

/** The device token this client presented for `email`, if any. */
export async function presentedDeviceToken(c: C, email: string): Promise<string | undefined> {
  return c.req.header(DEVICE_HEADER) || getCookie(c, await deviceCookieName(c, email));
}

/** The user's (non-revoked) device behind a token, trusted or not. */
export async function deviceForToken(c: C, token: string | undefined, userId: string) {
  if (!token) return undefined;
  const tokenHash = await hashToken(c.env.TOKEN_HMAC_KEY, token);
  return c
    .get("db")
    .select()
    .from(devices)
    .where(
      and(eq(devices.tokenHash, tokenHash), eq(devices.userId, userId), isNull(devices.revokedAt)),
    )
    .get();
}

export const isTrusted = (d: DeviceRow | undefined, now: number): d is DeviceRow =>
  !!d && !d.revokedAt && d.trustedUntil > iso(now);

/** After too many wrong PINs: the device needs an authenticator code again. */
export async function untrustDevice(c: C, deviceId: string) {
  const db = c.get("db");
  await db.batch([
    db
      .update(devices)
      .set({ trustedUntil: iso(c.get("now")) })
      .where(eq(devices.id, deviceId)),
    db.delete(sessions).where(eq(sessions.deviceId, deviceId)),
  ]);
}

/** A readable name from the User-Agent when the client doesn't send one. */
export function guessDeviceName(ua: string | undefined, platform: DevicePlatform): string {
  if (platform === "android") return "Android phone";
  if (!ua) return "Web browser";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  return os ? `${browser} on ${os}` : browser;
}

/* ---------- challenges ---------- */

export async function issueChallenge(
  c: C,
  userId: string,
  purpose: AuthPurpose,
  relink: boolean,
): Promise<string> {
  const token = randomToken();
  await c
    .get("db")
    .insert(challenges)
    .values({
      id: newId("ch", c.get("now")),
      userId,
      tokenHash: await hashToken(c.env.TOKEN_HMAC_KEY, token),
      purpose,
      relink,
      expiresAt: iso(c.get("now") + POLICY.challengeTtlMs),
    });
  return token;
}

/** A live challenge for `purpose`, or undefined (unknown, expired, or another purpose). */
export async function findChallenge(c: C, token: string, purpose: AuthPurpose) {
  const tokenHash = await hashToken(c.env.TOKEN_HMAC_KEY, token);
  const row = await c
    .get("db")
    .select()
    .from(challenges)
    .where(eq(challenges.tokenHash, tokenHash))
    .get();
  if (!row || row.purpose !== purpose || row.expiresAt <= iso(c.get("now"))) return undefined;
  return row;
}

/* ---------- finishing a sign-in ---------- */

interface FinishInput {
  user: UserRow;
  /** The user's existing device on this client (trusted or not), to re-trust instead of adding. */
  device: DeviceRow | undefined;
  deviceToken: string | undefined;
  platform: DevicePlatform;
  deviceName: string | undefined;
}

/**
 * Trusts the device for another 180 days (creating it if new), replaces its
 * session, and hands the tokens over: cookies on web, body on Android.
 */
export async function finishSignIn(c: C, input: FinishInput) {
  const db = c.get("db");
  const now = c.get("now");
  const key = c.env.TOKEN_HMAC_KEY;
  const trustedUntil = iso(now + POLICY.deviceTrustMs);

  let deviceId: string;
  let deviceToken: string;
  let platform: DevicePlatform;
  if (input.device && input.deviceToken) {
    deviceId = input.device.id;
    deviceToken = input.deviceToken;
    platform = input.device.platform;
    await db
      .update(devices)
      .set({ trustedUntil, lastSeenAt: iso(now) })
      .where(eq(devices.id, deviceId));
  } else {
    deviceId = newId("dev", now);
    deviceToken = randomToken();
    platform = input.platform;
    await db.insert(devices).values({
      id: deviceId,
      userId: input.user.id,
      tokenHash: await hashToken(key, deviceToken),
      name: input.deviceName || guessDeviceName(c.req.header("User-Agent"), platform),
      platform,
      trustedUntil,
      lastSeenAt: iso(now),
    });
  }

  const sessionToken = randomToken();
  const web = platform === "web";
  const expiresAt = iso(now + (web ? POLICY.web.sessionMs : POLICY.android.sessionMs));
  await db.batch([
    // One session per device: signing in again replaces the old one.
    db.delete(sessions).where(eq(sessions.deviceId, deviceId)),
    db.insert(sessions).values({
      id: newId("ses", now),
      userId: input.user.id,
      deviceId,
      tokenHash: await hashToken(key, sessionToken),
      expiresAt,
      idleExpiresAt: web ? iso(now + POLICY.web.idleMs) : null,
    }),
  ]);

  if (!web) return { tokens: { device: deviceToken, session: sessionToken } };

  setCookie(c, SESSION_COOKIE, sessionToken, {
    ...cookieBase,
    maxAge: POLICY.web.sessionMs / 1000,
  });
  setCookie(c, await deviceCookieName(c, input.user.email), deviceToken, {
    ...cookieBase,
    maxAge: POLICY.deviceTrustMs / 1000,
  });
  return { tokens: undefined };
}

export function clearSessionCookie(c: C) {
  deleteCookie(c, SESSION_COOKIE, cookieBase);
}

export async function clearDeviceCookie(c: C, email: string) {
  deleteCookie(c, await deviceCookieName(c, email), cookieBase);
}

/* ---------- reading the session ---------- */

/** Session token from `Authorization: Bearer` (Android) or the cookie (web). */
export function presentedSessionToken(c: C): string | undefined {
  const auth = c.req.header("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || undefined;
  return getCookie(c, SESSION_COOKIE);
}
