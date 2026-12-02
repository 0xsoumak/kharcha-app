import { Hono } from "hono";
import { errorResponse, notFound, onError } from "./errors";
import { csrf, requestContext } from "./middleware";
import { authRoutes } from "./routes/auth";
import { budgetRoutes } from "./routes/budgets";
import { categoryRoutes } from "./routes/categories";
import { deviceRoutes } from "./routes/devices";
import { entryRoutes } from "./routes/entries";
import { insightsRoutes } from "./routes/insights";
import { exportRoutes } from "./routes/export";
import { securityRoutes } from "./routes/security";
import { settingsRoutes } from "./routes/settings";
import { summaryRoutes } from "./routes/summary";
import { transactionRoutes } from "./routes/transactions";
import type { AppEnv } from "./types";

export interface AppOptions {
  /** Clock in ms. Tests pass a fake one to step through expiries and cooldowns. */
  now?: () => number;
}

export function createApp({ now = Date.now }: AppOptions = {}) {
  const app = new Hono<AppEnv>().basePath("/api");
  app.use(requestContext(now));
  app.use(csrf);
  app.onError(onError);
  app.notFound((c) => errorResponse(c, notFound()));

  return app
    .get("/health", async (c) => {
      await c.env.DB.prepare("SELECT 1").first();
      return c.json({ ok: true as const });
    })
    .route("/auth", authRoutes)
    .route("/devices", deviceRoutes)
    .route("/security", securityRoutes)
    .route("/transactions", transactionRoutes)
    .route("/entries", entryRoutes)
    .route("/categories", categoryRoutes)
    .route("/budgets", budgetRoutes)
    .route("/summary", summaryRoutes)
    .route("/insights", insightsRoutes)
    .route("/settings", settingsRoutes)
    .route("/export.csv", exportRoutes);
}

/** For the Hono RPC client in `packages/api-client`. */
export type AppType = ReturnType<typeof createApp>;
