import { challenges, users } from "@kharcha/db";
import type { Context } from "hono";
import { eq, sql } from "drizzle-orm";
import { authError } from "../errors";
import type { AppEnv } from "../types";
import { checkPin } from "./credentials";
import { POLICY } from "./policy";
import { untrustDevice } from "./session";

/**
 * Checks a PIN and counts wrong ones per user. The 5th wrong PIN in a row
 * untrusts `deviceId` (ending its sessions) and kills every open challenge,
 * so the next try needs a fresh authenticator code.
 */
export async function verifyPinOrCount(
  c: Context<AppEnv>,
  user: { id: string; pinHash: string | null; pinFailures: number },
  pin: string,
  deviceId: string | undefined,
): Promise<void> {
  const db = c.get("db");
  if (await checkPin(c.env.PIN_PEPPER, user.id, pin, user.pinHash)) {
    if (user.pinFailures > 0) {
      await db.update(users).set({ pinFailures: 0 }).where(eq(users.id, user.id));
    }
    return;
  }

  const row = await db
    .update(users)
    .set({ pinFailures: sql`${users.pinFailures} + 1` })
    .where(eq(users.id, user.id))
    .returning({ failures: users.pinFailures })
    .get();
  const failures = row?.failures ?? POLICY.pinMaxFailures;

  if (failures < POLICY.pinMaxFailures) {
    throw authError("invalid", "Wrong PIN.", { remaining: POLICY.pinMaxFailures - failures });
  }

  await db.batch([
    db.update(users).set({ pinFailures: 0 }).where(eq(users.id, user.id)),
    db.delete(challenges).where(eq(challenges.userId, user.id)),
  ]);
  if (deviceId) await untrustDevice(c, deviceId);
  throw authError(
    "untrusted",
    "Too many wrong PINs. For your safety this device is no longer trusted — verify with your authenticator.",
  );
}
