// pnpm kharcha:secrets [--remote] [--force]
//
// Generates the Worker's three auth secrets (PIN_PEPPER, TOTP_ENC_KEY,
// TOKEN_HMAC_KEY — 32 random bytes each).
//
//   (no flag)  write apps/api/.dev.vars for `wrangler dev` and the local CLI
//   --remote   `wrangler secret put` each one on the deployed Worker, then
//              print them once — save them; kharcha:create-user --remote needs them
//   --force    replace existing local secrets. Every PIN, authenticator and
//              token made with the old ones stops working.
import { newSecrets, SECRET_NAMES } from "@kharcha/api/auth-core";
import { existsSync, writeFileSync } from "node:fs";
import { cliArgs, fail } from "./lib/cli.ts";
import { DEV_VARS, formatDevVars } from "./lib/secrets.ts";
import { wranglerSecretPut } from "./lib/wrangler.ts";

const args = cliArgs({
  remote: { type: "boolean", default: false },
  force: { type: "boolean", default: false },
});
const secrets = newSecrets();

if (!args.remote) {
  if (existsSync(DEV_VARS) && !args.force) {
    fail(
      "apps/api/.dev.vars already exists. Replacing it breaks every local PIN and authenticator — pass --force if you mean it.",
    );
  }
  writeFileSync(DEV_VARS, formatDevVars(secrets), { encoding: "utf8", mode: 0o600 });
  console.log("✓ Wrote apps/api/.dev.vars (git-ignored).");
  if (args.force) console.log("  Local users need `pnpm kharcha:reset-auth` to sign in again.");
} else {
  for (const name of SECRET_NAMES) {
    wranglerSecretPut(name, secrets[name]);
    console.log(`✓ Set ${name} on the Worker.`);
  }
  console.log(
    "\nSave these in your password manager now. Cloudflare won't show them again, and\n" +
      "`pnpm kharcha:create-user --remote` / `kharcha:reset-auth --remote` read them from the environment:\n",
  );
  for (const name of SECRET_NAMES) console.log(`  ${name}=${secrets[name]}`);
  console.log("");
}
