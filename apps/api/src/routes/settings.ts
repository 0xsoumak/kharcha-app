// /api/settings — cycle start day, Android auto-lock, hide-amounts default.
import { settings } from "@kharcha/db";
import { settingsPatchSchema } from "@kharcha/shared";
import { Hono } from "hono";
import { iso } from "../auth/session";
import { loadSettings } from "../data/settings";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody } from "../validate";

export const settingsRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get("/", async (c) => c.json(await loadSettings(c.get("db"), c.get("auth").userId)))

  .patch("/", jsonBody(settingsPatchSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const patch = { ...c.req.valid("json"), updatedAt: iso(c.get("now")) };
    // Upsert: users made before the settings row existed get one now.
    await db
      .insert(settings)
      .values({ userId, ...patch })
      .onConflictDoUpdate({ target: settings.userId, set: patch });
    return c.json(await loadSettings(db, userId));
  });
