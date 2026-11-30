// The Worker: /api/* runs this Hono app (from Phase 6 the web build is served
// as static assets alongside it); the daily Cron Trigger runs maintenance.
import { createApp } from "./app";
import { runMaintenance } from "./maintenance";
import type { Env } from "./types";

export type { AppType } from "./app";
export type { Env } from "./types";

const app = createApp();

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
  scheduled: (controller, env, ctx) => {
    // Failures surface in the Worker's cron logs; the next run picks up the rest.
    ctx.waitUntil(runMaintenance(env.DB, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
