// /api/devices — the signed-in user's trusted devices. Revoking one ends its
// sessions immediately; its token can never be trusted again.
import { devices, sessions } from "@kharcha/db";
import type { Device } from "@kharcha/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { clearDeviceCookie, clearSessionCookie, iso } from "../auth/session";
import { notFound } from "../errors";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";

export const deviceRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const auth = c.get("auth");
    const rows = await c
      .get("db")
      .select()
      .from(devices)
      .where(and(eq(devices.userId, auth.userId), isNull(devices.revokedAt)))
      .orderBy(desc(devices.lastSeenAt))
      .all();
    const list: Device[] = rows.map((d) => ({
      id: d.id,
      name: d.name,
      platform: d.platform,
      lastSeenAt: d.lastSeenAt,
      trustedUntil: d.trustedUntil,
      current: d.id === auth.deviceId,
    }));
    return c.json(list);
  })

  .delete("/:id", async (c) => {
    const auth = c.get("auth");
    const db = c.get("db");
    const id = c.req.param("id");
    const [revoked] = await db.batch([
      db
        .update(devices)
        .set({ revokedAt: iso(c.get("now")) })
        .where(and(eq(devices.id, id), eq(devices.userId, auth.userId), isNull(devices.revokedAt)))
        .returning({ id: devices.id }),
      db.delete(sessions).where(and(eq(sessions.deviceId, id), eq(sessions.userId, auth.userId))),
    ]);
    if (!revoked.length) throw notFound("That device isn’t in your list.");

    const signedOut = id === auth.deviceId;
    if (signedOut) {
      clearSessionCookie(c);
      await clearDeviceCookie(c, auth.email);
    }
    return c.json({ signedOut });
  });
