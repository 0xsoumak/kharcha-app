import type { Db } from "@kharcha/db";
import type { DevicePlatform } from "@kharcha/shared";
import type { AuthSecrets } from "./auth/credentials";
import type { AiBinding } from "./data/describe";

/** Worker bindings: D1, Workers AI and the three auth secrets. */
export interface Env extends AuthSecrets {
  DB: D1Database;
  /** "Describe it" parsing. Optional: without it (tests) the rule-based parser answers. */
  AI?: AiBinding;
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
