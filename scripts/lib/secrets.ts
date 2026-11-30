// Where the CLI finds the Worker's auth secrets. It must hash PINs and
// encrypt TOTP secrets with the exact values the Worker uses:
//   local  — apps/api/.dev.vars (what `wrangler dev` reads; git-ignored)
//   remote — PIN_PEPPER, TOTP_ENC_KEY, TOKEN_HMAC_KEY in the environment
//            (Cloudflare never shows a secret again after `wrangler secret put`,
//            so keep them in your password manager).
import { SECRET_NAMES, type AuthSecrets } from "@kharcha/api/auth-core";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail } from "./cli.ts";
import { API_DIR, type Target } from "./wrangler.ts";

export const DEV_VARS = join(API_DIR, ".dev.vars");

/** Parses `KEY=value` lines (the dotenv subset Wrangler uses). */
export function parseDevVars(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    out[m[1]!] = m[2]!.replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

export function formatDevVars(secrets: AuthSecrets): string {
  return (
    "# Local Worker secrets for `wrangler dev` and the kharcha:* CLI. Never commit.\n" +
    SECRET_NAMES.map((k) => `${k}=${secrets[k]}`).join("\n") +
    "\n"
  );
}

export function loadSecrets(target: Target): AuthSecrets {
  let source: Record<string, string | undefined>;
  let where: string;
  if (target === "local") {
    if (!existsSync(DEV_VARS)) fail("No apps/api/.dev.vars yet. Run `pnpm kharcha:secrets` first.");
    source = parseDevVars(readFileSync(DEV_VARS, "utf8"));
    where = "apps/api/.dev.vars";
  } else {
    source = process.env;
    where = "the environment";
  }
  const missing = SECRET_NAMES.filter((k) => !source[k]);
  if (missing.length) {
    fail(
      `Missing ${missing.join(", ")} in ${where}.` +
        (target === "remote"
          ? " Export the same values you set with `wrangler secret put`."
          : " Run `pnpm kharcha:secrets --force` to regenerate (this signs everyone out)."),
    );
  }
  return {
    PIN_PEPPER: source.PIN_PEPPER!,
    TOTP_ENC_KEY: source.TOTP_ENC_KEY!,
    TOKEN_HMAC_KEY: source.TOKEN_HMAC_KEY!,
  };
}
