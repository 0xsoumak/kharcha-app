// Playwright's web server: the real Worker (API + the built web app as
// static assets) on a throwaway local D1, so e2e runs never touch your own
// local database or apps/api/.dev.vars.
//
//   1. apps/web/.e2e/  — fresh each run: wrangler.json, .dev.vars, D1 state
//   2. migrations, then the two users in e2e/fixtures.ts (dev user seeded)
//   3. wrangler dev on PORT
//
// Needs `pnpm --filter @kharcha/web build` first (Playwright's webServer does it).
import { encryptTotpSecret, hashPin, newSecrets, SECRET_NAMES } from "@kharcha/api/auth-core";
import { newId } from "@kharcha/db";
import { buildDevSeedSql, generateDevData, sqlValue } from "@kharcha/db/seed";
import { DEFAULT_CATEGORIES, todayLocal } from "@kharcha/shared";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_USER, NEW_USER, PORT, type E2eUser } from "./fixtures";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const API_DIR = resolve(WEB_DIR, "../api");
const DB_DIR = resolve(WEB_DIR, "../../packages/db");
const DIR = join(WEB_DIR, ".e2e");
const STATE = join(DIR, "state");
const ASSETS = join(WEB_DIR, "build/client");

const WRANGLER = join(
  dirname(createRequire(join(API_DIR, "package.json")).resolve("wrangler/package.json")),
  "bin/wrangler.js",
);

if (!existsSync(join(ASSETS, "index.html"))) {
  console.error("No web build. Run `pnpm --filter @kharcha/web build` first.");
  process.exit(1);
}

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

const rel = (p: string) => relative(DIR, p).replaceAll("\\", "/");
writeFileSync(
  join(DIR, "wrangler.json"),
  JSON.stringify(
    {
      name: "kharcha-e2e",
      main: rel(join(API_DIR, "src/index.ts")),
      compatibility_date: "2026-11-01",
      compatibility_flags: ["nodejs_compat"],
      assets: {
        directory: rel(ASSETS),
        not_found_handling: "single-page-application",
        run_worker_first: ["/api/*"],
      },
      d1_databases: [
        {
          binding: "DB",
          database_name: "kharcha",
          database_id: "00000000-0000-0000-0000-00000000e2e0",
          migrations_dir: rel(join(DB_DIR, "migrations")),
        },
      ],
    },
    null,
    2,
  ),
);
const secrets = newSecrets();
writeFileSync(join(DIR, ".dev.vars"), SECRET_NAMES.map((k) => `${k}=${secrets[k]}`).join("\n"));

function wrangler(args: string[]) {
  const r = spawnSync(
    process.execPath,
    [WRANGLER, ...args, "--config", "wrangler.json", "--persist-to", STATE],
    { cwd: DIR, encoding: "utf8", env: { ...process.env, CI: "1" } },
  );
  if (r.status !== 0) {
    process.stderr.write(r.stdout + r.stderr);
    process.exit(1);
  }
}

async function credentialsSql(id: string, user: E2eUser) {
  return (
    `UPDATE users SET pin_hash = ${sqlValue(await hashPin(secrets.PIN_PEPPER, id, user.pin))}, ` +
    `totp_secret_enc = ${sqlValue(await encryptTotpSecret(secrets.TOTP_ENC_KEY, id, user.totpSecret))} ` +
    `WHERE id = ${sqlValue(id)};`
  );
}

const now = new Date().toISOString();
const devId = newId("usr");
const newUserId = newId("usr");
const sql = [
  buildDevSeedSql({
    userId: devId,
    email: DEV_USER.email,
    userExists: false,
    data: generateDevData({ today: todayLocal() }),
    now,
  }),
  await credentialsSql(devId, DEV_USER),
  `INSERT INTO users (id, email, is_dev, created_at) VALUES (${sqlValue(newUserId)}, ${sqlValue(NEW_USER.email)}, 0, ${sqlValue(now)});`,
  `INSERT INTO settings (user_id) VALUES (${sqlValue(newUserId)});`,
  `INSERT INTO categories (id, user_id, name, kind, nature, emoji, sort) VALUES\n  ` +
    DEFAULT_CATEGORIES.map(
      (c, i) =>
        `(${sqlValue(newId("cat"))}, ${sqlValue(newUserId)}, ${sqlValue(c.name)}, ${sqlValue(c.kind)}, ${sqlValue(c.nature)}, ${sqlValue(c.emoji)}, ${i})`,
    ).join(",\n  ") +
    ";",
  await credentialsSql(newUserId, NEW_USER),
].join("\n");
writeFileSync(join(DIR, "seed.sql"), sql);

wrangler(["d1", "migrations", "apply", "kharcha", "--local"]);
wrangler(["d1", "execute", "kharcha", "--local", "--yes", "--file", "seed.sql"]);

const dev = spawn(
  process.execPath,
  [
    WRANGLER,
    "dev",
    "--config",
    "wrangler.json",
    "--persist-to",
    STATE,
    "--port",
    String(PORT),
    "--ip",
    "127.0.0.1",
  ],
  { cwd: DIR, stdio: "inherit", env: { ...process.env, CI: "1" } },
);
const stop = () => dev.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
dev.on("exit", (code) => process.exit(code ?? 0));
