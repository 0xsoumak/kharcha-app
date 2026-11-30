// pnpm kharcha:reset-auth --email you@example.com
//
// "Lost everything" recovery (no PIN, no authenticator, no backup codes):
// sets a new PIN, links a new authenticator, prints new backup codes, and
// signs out and untrusts every device. Money data is not touched.
import { emailSchema } from "@kharcha/shared";
import { cliArgs, fail } from "./lib/cli.ts";
import { buildResetAuthSql, printBackupCodes, promptCredentials } from "./lib/credentials.ts";
import { ask, closePrompts } from "./lib/prompt.ts";
import { loadSecrets } from "./lib/secrets.ts";
import { d1ExecFile, d1Query, requireMigrated } from "./lib/wrangler.ts";

const args = cliArgs({ email: { type: "string" } });
const parsed = emailSchema.safeParse(args.email ?? "");
if (!parsed.success) fail("--email needs a valid email address");
const email = parsed.data;

const secrets = loadSecrets();
requireMigrated();

const [user] = d1Query<{ id: string; is_dev: number }>(
  `SELECT id, is_dev FROM users WHERE email = '${email.replace(/'/g, "''")}'`,
);
if (!user) fail(`No user ${email} in the remote database.`);

console.log(
  `This resets the PIN, authenticator and backup codes of ${email} (${user.is_dev ? "dev" : "prod"})\n` +
    "and signs out every device. Entries, categories and limits are kept.",
);
if ((await ask("Type the email to confirm: ")).toLowerCase() !== email) fail("Not confirmed.");

const credentials = await promptCredentials(email);
closePrompts();

d1ExecFile(
  await buildResetAuthSql({
    secrets,
    userId: user.id,
    email,
    credentials,
    now: new Date().toISOString(),
  }),
);

printBackupCodes(credentials.backupCodes);
console.log(`✓ ${email} has new credentials. Every device needs an authenticator code again.`);
