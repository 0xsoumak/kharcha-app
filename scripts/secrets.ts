// pnpm kharcha:secrets [--force]
//
// The Worker's three auth secrets (PIN_PEPPER, TOTP_ENC_KEY, TOKEN_HMAC_KEY —
// 32 random bytes each) live in apps/api/.dev.vars, and the deployed Worker
// gets the same values, so `pnpm dev`, the CLI and production all agree.
//
//   (no flag)  create apps/api/.dev.vars if it's missing, then set its values
//              on the deployed Worker. Safe to re-run.
//   --force    make new values. Every PIN, authenticator and sign-in made with
//              the old ones stops working (users need `pnpm kharcha:reset-auth`).
//
// Deploy the Worker once first. Back up .dev.vars in your password manager.
import { newSecrets, SECRET_NAMES } from "@kharcha/api/auth-core";
import { existsSync, writeFileSync } from "node:fs";
import { cliArgs } from "./lib/cli.ts";
import { DEV_VARS, formatDevVars, loadSecrets } from "./lib/secrets.ts";
import { wranglerSecretPut } from "./lib/wrangler.ts";

const args = cliArgs({ force: { type: "boolean", default: false } });

if (!existsSync(DEV_VARS) || args.force) {
  writeFileSync(DEV_VARS, formatDevVars(newSecrets()), { encoding: "utf8", mode: 0o600 });
  console.log(`✓ Wrote ${args.force ? "new values to " : ""}apps/api/.dev.vars (git-ignored).`);
}

const secrets = loadSecrets();
for (const name of SECRET_NAMES) {
  wranglerSecretPut(name, secrets[name]);
  console.log(`✓ Set ${name} on the Worker.`);
}
console.log("\nKeep a copy of apps/api/.dev.vars in your password manager.");
if (args.force) console.log("Existing users need `pnpm kharcha:reset-auth` to sign in again.");
