// Where the CLI finds the Worker's auth secrets: apps/api/.dev.vars
// (git-ignored). `wrangler dev` reads the same file, and `pnpm kharcha:secrets`
// writes it and sets the same values on the deployed Worker, so local dev,
// the CLI and production all hash PINs and encrypt TOTP secrets alike.
import { SECRET_NAMES, type AuthSecrets } from "@kharcha/api/auth-core";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail } from "./cli.ts";
import { API_DIR } from "./wrangler.ts";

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

export function loadSecrets(): AuthSecrets {
  if (!existsSync(DEV_VARS)) fail("No apps/api/.dev.vars yet. Run `pnpm kharcha:secrets` first.");
  const source = parseDevVars(readFileSync(DEV_VARS, "utf8"));
  const missing = SECRET_NAMES.filter((k) => !source[k]);
  if (missing.length) {
    fail(
      `Missing ${missing.join(", ")} in apps/api/.dev.vars. ` +
        "Run `pnpm kharcha:secrets --force` to regenerate (this signs everyone out).",
    );
  }
  return {
    PIN_PEPPER: source.PIN_PEPPER!,
    TOTP_ENC_KEY: source.TOTP_ENC_KEY!,
    TOKEN_HMAC_KEY: source.TOKEN_HMAC_KEY!,
  };
}
