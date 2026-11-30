// /api/security — change PIN, backup codes, re-link the authenticator.
// Everything needs a session; PIN checks share the sign-in lockout.
import { backupCodes, newId, users } from "@kharcha/db";
import { changePinSchema, regenerateBackupCodesSchema, relinkConfirmSchema } from "@kharcha/shared";
import { and, count, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { encryptTotpSecret, hashBackupCode, hashPin, newBackupCodes } from "../auth/credentials";
import { decrypt, encrypt } from "../auth/crypto";
import { verifyPinOrCount } from "../auth/pin";
import { POLICY } from "../auth/policy";
import { clearSessionCookie } from "../auth/session";
import { newTotpSecret, otpauthUri, verifyTotp } from "../auth/totp";
import { authError, HttpError } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody } from "../validate";

async function currentUser(c: Context<AppEnv>) {
  const user = await c
    .get("db")
    .select()
    .from(users)
    .where(eq(users.id, c.get("auth").userId))
    .get();
  if (!user) throw authError("expired", "Please sign in.");
  return user;
}

/** PIN check that signs this device out if it's the 5th wrong one. */
async function requirePin(c: Context<AppEnv>, pin: string) {
  const user = await currentUser(c);
  try {
    await verifyPinOrCount(c, user, pin, c.get("auth").deviceId);
  } catch (err) {
    if (err instanceof HttpError && err.extra.reason === "untrusted") clearSessionCookie(c);
    throw err;
  }
  return user;
}

const RELINK_CONTEXT = "relink";

export const securityRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .post("/pin", jsonBody(changePinSchema), async (c) => {
    const { currentPin, newPin } = c.req.valid("json");
    const user = await requirePin(c, currentPin);
    await c
      .get("db")
      .update(users)
      .set({ pinHash: await hashPin(c.env.PIN_PEPPER, user.id, newPin), pinFailures: 0 })
      .where(eq(users.id, user.id));
    return c.json({ ok: true as const });
  })

  .get("/backup-codes", async (c) => {
    const row = await c
      .get("db")
      .select({ n: count() })
      .from(backupCodes)
      .where(and(eq(backupCodes.userId, c.get("auth").userId), isNull(backupCodes.usedAt)))
      .get();
    return c.json({ remaining: row?.n ?? 0 });
  })

  /** New set of codes, shown once. The old ones stop working. */
  .post("/backup-codes", jsonBody(regenerateBackupCodesSchema), async (c) => {
    const user = await requirePin(c, c.req.valid("json").pin);
    const db = c.get("db");
    const now = c.get("now");
    const codes = newBackupCodes();
    const rows = await Promise.all(
      codes.map(async (code) => ({
        id: newId("bkc", now),
        userId: user.id,
        codeHash: await hashBackupCode(c.env.TOKEN_HMAC_KEY, user.id, code),
      })),
    );
    await db.batch([
      db.delete(backupCodes).where(eq(backupCodes.userId, user.id)),
      db.insert(backupCodes).values(rows),
    ]);
    return c.json({ codes });
  })

  /**
   * Step 1: a new secret to scan. Nothing is saved yet — the secret travels
   * back encrypted (`pending`), so the old authenticator keeps working until
   * the new one is confirmed.
   */
  .post("/totp/relink", async (c) => {
    const auth = c.get("auth");
    const secret = newTotpSecret();
    const pending = await encrypt(
      c.env.TOTP_ENC_KEY,
      JSON.stringify({ u: auth.userId, s: secret, e: c.get("now") + POLICY.relinkTtlMs }),
      RELINK_CONTEXT,
    );
    return c.json({ secret, uri: otpauthUri(secret, auth.email), pending });
  })

  /** Step 2: one code from the new app proves it works; then it replaces the old one. */
  .post("/totp/relink/confirm", jsonBody(relinkConfirmSchema), async (c) => {
    const { pending, code } = c.req.valid("json");
    const auth = c.get("auth");
    const now = c.get("now");
    const raw = await decrypt(c.env.TOTP_ENC_KEY, pending, RELINK_CONTEXT);
    const p = raw ? (JSON.parse(raw) as { u: string; s: string; e: number }) : null;
    if (!p || p.u !== auth.userId || p.e <= now) {
      throw authError("expired", "That took too long. Start the re-link again.");
    }
    const step = await verifyTotp(p.s, code, now, null);
    if (step === null) {
      throw authError("mismatch", "That code didn’t match. Check the new entry in your app.");
    }
    await c
      .get("db")
      .update(users)
      .set({
        totpSecretEnc: await encryptTotpSecret(c.env.TOTP_ENC_KEY, auth.userId, p.s),
        totpLastStep: step,
      })
      .where(eq(users.id, auth.userId));
    return c.json({ ok: true as const });
  });
