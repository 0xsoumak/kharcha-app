import type { Db } from "@kharcha/db";
import type { DevicePlatform } from "@kharcha/shared";
import type { AuthSecrets } from "./auth/credentials";

/** Worker bindings: D1 plus the three auth secrets. */
export interface Env extends AuthSecrets {
  DB: D1Database;
}

/** Who is making the request, set by `requireAuth`. */
export interface AuthContext {
  userId: string;
  email: string;
  isDev: boolean;
  sessionId: string;
  deviceId: string;
  platform: DevicePlatform;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    db: Db;
    /** Request time in ms — one clock per request, injectable in tests. */
    now: number;
    requestId: string;
    auth: AuthContext;
  };
}
