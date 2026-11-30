// pnpm kharcha:seed-dev [--reset] [--remote] [--email dev@kharcha.local]
//
// Fills the dev user with ≈3 cycles of realistic dummy data. Touches ONLY the
// dev user: refuses an email that belongs to a real user, and every delete is
// also scoped to is_dev = 1 in SQL. Never exposed via the API.
//
//   (no flag)  seed if the dev user has no data yet
//   --reset    wipe the dev user's money data and seed again (auth rows kept)
//   --remote   the Cloudflare D1 database instead of local
import { newId } from "@kharcha/db";
import { DEV_EMAIL, buildDevSeedSql, generateDevData } from "@kharcha/db/seed";
import { todayLocal } from "@kharcha/shared";
import { cliArgs, fail } from "./lib/cli.ts";
import { d1ExecFile, d1Query, requireMigrated, type Target } from "./lib/wrangler.ts";

const args = cliArgs({
  reset: { type: "boolean", default: false },
  remote: { type: "boolean", default: false },
  email: { type: "string", default: DEV_EMAIL },
});
const target: Target = args.remote ? "remote" : "local";
const email = args.email.trim().toLowerCase();

requireMigrated(target);

const [user] = d1Query<{ id: string; is_dev: number }>(
  target,
  `SELECT id, is_dev FROM users WHERE email = '${email.replace(/'/g, "''")}'`,
);
if (user && user.is_dev !== 1) {
  fail(`${email} is a real (non-dev) user. seed-dev only ever touches the dev user.`);
}

if (user && !args.reset) {
  const [{ n } = { n: 0 }] = d1Query<{ n: number }>(
    target,
    `SELECT count(*) AS n FROM transactions WHERE user_id = '${user.id}'`,
  );
  if (n > 0) fail(`The dev user already has ${n} entries. Pass --reset to wipe and re-seed.`);
}

const userId = user?.id ?? newId("usr");
const data = generateDevData({ today: todayLocal() });
const sql = buildDevSeedSql({
  userId,
  email,
  userExists: Boolean(user),
  data,
  now: new Date().toISOString(),
});

d1ExecFile(target, sql);

console.log(
  `✓ Seeded ${email} (${target}): ${data.transactions.length} entries, ` +
    `${data.categories.length} categories, ${data.budgets.length} limits.` +
    (user
      ? ""
      : "\n  New dev user created without a PIN/authenticator — set them with kharcha:create-user."),
);
