// pnpm kharcha:create-user --email you@example.com --env prod|dev [--remote]
//
// Creates a user: sets a PIN, shows the authenticator QR, confirms one code
// and prints 8 backup codes. --env dev also works on the dev user made by
// kharcha:seed-dev, giving it credentials. A real user starts with the
// default categories and no data.
//
// Uses the Worker's secrets: apps/api/.dev.vars locally, or PIN_PEPPER,
// TOTP_ENC_KEY and TOKEN_HMAC_KEY from the environment with --remote.
import { newId } from "@kharcha/db";
import { emailSchema } from "@kharcha/shared";
import { cliArgs, fail, parseEnv } from "./lib/cli.ts";
import { buildCreateUserSql, printBackupCodes, promptCredentials } from "./lib/credentials.ts";
import { closePrompts } from "./lib/prompt.ts";
import { loadSecrets } from "./lib/secrets.ts";
import { d1ExecFile, d1Query, requireMigrated, type Target } from "./lib/wrangler.ts";

const args = cliArgs({
  email: { type: "string" },
  env: { type: "string" },
  remote: { type: "boolean", default: false },
});
const parsed = emailSchema.safeParse(args.email ?? "");
if (!parsed.success) fail("--email needs a valid email address");
const email = parsed.data;
const isDev = parseEnv(args.env) === "dev";
const target: Target = args.remote ? "remote" : "local";

const secrets = loadSecrets(target);
requireMigrated(target);

const [existing] = d1Query<{ id: string; is_dev: number; has_pin: number }>(
  target,
  `SELECT id, is_dev, pin_hash IS NOT NULL AS has_pin FROM users WHERE email = '${email.replace(/'/g, "''")}'`,
);
if (existing) {
  if (existing.has_pin) {
    fail(
      `${email} already exists. To start its credentials over, use \`pnpm kharcha:reset-auth\`.`,
    );
  }
  if (Boolean(existing.is_dev) !== isDev) {
    fail(`${email} exists as a ${existing.is_dev ? "dev" : "prod"} user, not --env ${args.env}.`);
  }
}

console.log(`Creating ${isDev ? "dev" : "prod"} user ${email} in the ${target} database.\n`);
const userId = existing?.id ?? newId("usr");
const credentials = await promptCredentials(email);
closePrompts();

d1ExecFile(
  target,
  await buildCreateUserSql({ secrets, userId, email, isDev, exists: !!existing, credentials }),
);

printBackupCodes(credentials.backupCodes);
console.log(`✓ ${email} is ready. Sign in with the email, an authenticator code and your PIN.`);
