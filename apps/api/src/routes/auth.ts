// /api/auth — sign-in (email → authenticator code → PIN), Forgot PIN, lost
// authenticator (backup code), sign-out, and who am I. Answers never reveal
// whether an email exists: unknown emails get the same steps and errors.
import { backupCodes, challenges, sessions, users, type Db } from "@kharcha/db";
import {
  authBackupCodeSchema,
  authPinSchema,
  authStartSchema,
  authTotpSchema,
  pinResetSchema,
  type Me,
} from "@kharcha/shared";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import {
  decryptTotpSecret,
  emailKey,
  hashBackupCode,
  hashPin,
  hashToken,
} from "../auth/credentials";
import { assertNotLocked, clearAttempts, recordFailure, throttle } from "../auth/limits";
import { verifyPinOrCount } from "../auth/pin";
import { POLICY } from "../auth/policy";
import {
  clearSessionCookie,
  deviceForToken,
  findChallenge,
  findUserByEmail,
  finishSignIn,
  isTrusted,
  iso,
  issueChallenge,
  presentedDeviceToken,
  presentedSessionToken,
  type UserRow,
} from "../auth/session";
import { verifyTotp } from "../auth/totp";
import { loadSettings } from "../data/settings";
import { authError } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody } from "../validate";

/** Per-IP throttle on every unauthenticated sign-in endpoint. */
const ipThrottle = createMiddleware<AppEnv>(async (c, next) => {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  await throttle(c.get("db"), `ip:${ip}`, c.get("now"), POLICY.ip);
  await next();
});

const CODE_COOLDOWN = "Too many wrong codes. Take a break and try again.";
const STEP_EXPIRED = "That step expired. Start again.";

const codeKey = async (key: string, email: string) => `totp:${await emailKey(key, email)}`;

/** Accepts a TOTP code and claims its step, so the same code can't be used twice. */
async function acceptTotp(db: Db, encKey: string, user: UserRow, code: string, now: number) {
  if (!user.totpSecretEnc) return false;
  const secret = await decryptTotpSecret(encKey, user.id, user.totpSecretEnc);
  if (!secret) return false;
  const step = await verifyTotp(secret, code, now, user.totpLastStep);
  if (step === null) return false;
  const claimed = await db
    .update(users)
    .set({ totpLastStep: step })
    .where(and(eq(users.id, user.id), or(isNull(users.totpLastStep), lt(users.totpLastStep, step))))
    .returning({ id: users.id })
    .get();
  return !!claimed;
}

export const authRoutes = new Hono<AppEnv>()
  /** Which step comes next: PIN on a trusted device, otherwise an authenticator code. */
  .post("/start", ipThrottle, jsonBody(authStartSchema), async (c) => {
    const { email } = c.req.valid("json");
    const user = await findUserByEmail(c.get("db"), email);
    let next: "totp" | "pin" = "totp";
    if (user?.pinHash) {
      const device = await deviceForToken(c, await presentedDeviceToken(c, email), user.id);
      if (isTrusted(device, c.get("now"))) next = "pin";
    }
    return c.json({ next });
  })

  /** Authenticator code → challenge for the PIN step (or for setting a new PIN). */
  .post("/totp", ipThrottle, jsonBody(authTotpSchema), async (c) => {
    const { email, code, purpose } = c.req.valid("json");
    const db = c.get("db");
    const now = c.get("now");
    const key = await codeKey(c.env.TOKEN_HMAC_KEY, email);
    await assertNotLocked(db, key, now, CODE_COOLDOWN);

    const user = await findUserByEmail(db, email);
    if (!user || !(await acceptTotp(db, c.env.TOTP_ENC_KEY, user, code, now))) {
      const remaining = await recordFailure(db, key, now, POLICY.totp, CODE_COOLDOWN);
      throw authError(
        "invalid",
        "That code didn’t work. Codes change every 30 seconds — try the current one.",
        { remaining },
      );
    }
    await clearAttempts(db, key);
    return c.json({ challenge: await issueChallenge(c, user.id, purpose, false) });
  })

  /** Lost authenticator: one single-use backup code → challenge that requires a re-link. */
  .post("/backup-code", ipThrottle, jsonBody(authBackupCodeSchema), async (c) => {
    const { email, code } = c.req.valid("json");
    const db = c.get("db");
    const now = c.get("now");
    const key = await codeKey(c.env.TOKEN_HMAC_KEY, email);
    await assertNotLocked(db, key, now, CODE_COOLDOWN);

    const user = await findUserByEmail(db, email);
    const used = user
      ? await db
          .update(backupCodes)
          .set({ usedAt: iso(now) })
          .where(
            and(
              eq(backupCodes.userId, user.id),
              eq(backupCodes.codeHash, await hashBackupCode(c.env.TOKEN_HMAC_KEY, user.id, code)),
              isNull(backupCodes.usedAt),
            ),
          )
          .returning({ id: backupCodes.id })
          .get()
      : undefined;
    if (!user || !used) {
      const remaining = await recordFailure(db, key, now, POLICY.totp, CODE_COOLDOWN);
      throw authError("invalid", "That backup code didn’t work. Each code works once.", {
        remaining,
      });
    }
    await clearAttempts(db, key);
    return c.json({ challenge: await issueChallenge(c, user.id, "signin", true) });
  })

  /** PIN, with a challenge (new device) or from a trusted device → session. */
  .post("/pin", ipThrottle, jsonBody(authPinSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const user = await findUserByEmail(db, body.email);
    const deviceToken = await presentedDeviceToken(c, body.email);
    const device = user ? await deviceForToken(c, deviceToken, user.id) : undefined;

    let challenge: { id: string; relink: boolean } | undefined;
    if (body.challenge) {
      const ch = await findChallenge(c, body.challenge, "signin");
      if (!ch || !user || ch.userId !== user.id) throw authError("expired", STEP_EXPIRED);
      challenge = ch;
    } else if (!user || !isTrusted(device, c.get("now"))) {
      throw authError("untrusted", "This device needs your authenticator code first.");
    }

    await verifyPinOrCount(c, user, body.pin, device?.id);

    if (challenge) {
      // Single use, even if two requests race with the same challenge.
      const redeemed = await db
        .delete(challenges)
        .where(eq(challenges.id, challenge.id))
        .returning({ id: challenges.id })
        .get();
      if (!redeemed) throw authError("expired", STEP_EXPIRED);
    }

    const { tokens } = await finishSignIn(c, {
      user,
      device,
      deviceToken,
      platform: body.platform,
      deviceName: body.deviceName,
    });
    return c.json({ relinkRequired: challenge?.relink ?? false, ...(tokens && { tokens }) });
  })

  /** Forgot PIN: after an authenticator code with purpose "reset", set a new PIN and sign in. */
  .post("/pin/reset", ipThrottle, jsonBody(pinResetSchema), async (c) => {
    const body = c.req.valid("json");
    const db = c.get("db");
    const ch = await findChallenge(c, body.challenge, "reset");
    const redeemed = ch
      ? await db
          .delete(challenges)
          .where(eq(challenges.id, ch.id))
          .returning({ userId: challenges.userId })
          .get()
      : undefined;
    if (!redeemed) throw authError("expired", STEP_EXPIRED);

    const user = await db
      .update(users)
      .set({
        pinHash: await hashPin(c.env.PIN_PEPPER, redeemed.userId, body.newPin),
        pinFailures: 0,
      })
      .where(eq(users.id, redeemed.userId))
      .returning()
      .get();
    if (!user) throw authError("expired", STEP_EXPIRED);

    const deviceToken = await presentedDeviceToken(c, user.email);
    const device = await deviceForToken(c, deviceToken, user.id);
    const { tokens } = await finishSignIn(c, {
      user,
      device,
      deviceToken,
      platform: body.platform,
      deviceName: body.deviceName,
    });
    return c.json({ relinkRequired: false, ...(tokens && { tokens }) });
  })

  /** Ends this session. The device stays trusted ("Welcome back" next time). */
  .post("/logout", async (c) => {
    const token = presentedSessionToken(c);
    if (token) {
      await c
        .get("db")
        .delete(sessions)
        .where(eq(sessions.tokenHash, await hashToken(c.env.TOKEN_HMAC_KEY, token)));
    }
    clearSessionCookie(c);
    return c.json({ ok: true as const });
  })

  .get("/me", requireAuth, async (c) => {
    const auth = c.get("auth");
    const me: Me = {
      id: auth.userId,
      email: auth.email,
      isDev: auth.isDev,
      settings: await loadSettings(c.get("db"), auth.userId),
    };
    return c.json(me);
  });
