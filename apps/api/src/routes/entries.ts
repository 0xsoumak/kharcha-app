// /api/entries/parse — "Describe it": free text → a draft for the review form.
// Never saves anything; the client shows the draft in the normal form.
import { entryParseInputSchema } from "@kharcha/shared";
import { Hono } from "hono";
import { listCategories } from "../data/money";
import { describeEntry } from "../data/describe";
import { loadSettings, localToday } from "../data/settings";
import { requireAuth } from "../middleware";
import type { AppEnv } from "../types";
import { jsonBody } from "../validate";

export const entryRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/parse", jsonBody(entryParseInputSchema), async (c) => {
    const { userId } = c.get("auth");
    const db = c.get("db");
    const [categories, settings] = await Promise.all([
      listCategories(db, userId),
      loadSettings(db, userId),
    ]);
    const today = localToday(c.get("now"), settings);
    return c.json(await describeEntry(c.env.AI, c.req.valid("json").text, categories, today));
  });
