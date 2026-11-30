// Runs the API workspace's Wrangler (so it picks up apps/api/wrangler.toml and
// its local D1 state) without going through a shell — SQL never gets
// re-quoted by cmd.exe or sh.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fail } from "./cli.ts";

export const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../apps/api");
const WRANGLER_BIN = join(
  dirname(createRequire(join(API_DIR, "package.json")).resolve("wrangler/package.json")),
  "bin/wrangler.js",
);

export type Target = "local" | "remote";
export const DATABASE = "kharcha";

function run(
  args: string[],
  { quiet = false, input }: { quiet?: boolean; input?: string } = {},
): string {
  const r = spawnSync(process.execPath, [WRANGLER_BIN, ...args], {
    cwd: API_DIR,
    encoding: "utf8",
    input,
    env: { ...process.env, CI: "1" }, // non-interactive: no prompts, no update banners
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) {
    if (!quiet) process.stderr.write(r.stdout + r.stderr);
    throw new Error(`wrangler ${args.slice(0, 3).join(" ")} failed`);
  }
  return r.stdout;
}

/** Runs a read query and returns its rows. */
export function d1Query<T>(target: Target, sql: string): T[] {
  const out = run(["d1", "execute", DATABASE, `--${target}`, "--json", "--command", sql], {
    quiet: true,
  });
  const parsed = JSON.parse(out) as { results: T[] }[];
  return parsed.flatMap((r) => r.results);
}

/** Runs a SQL script (many statements) from a temporary file. */
export function d1ExecFile(target: Target, sql: string): void {
  const dir = mkdtempSync(join(tmpdir(), "kharcha-"));
  const file = join(dir, "script.sql");
  try {
    writeFileSync(file, sql, "utf8");
    run(["d1", "execute", DATABASE, `--${target}`, "--yes", "--file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Fails with a helpful message when the tables don't exist yet. */
export function requireMigrated(target: Target): void {
  try {
    d1Query(target, "SELECT 1 FROM users LIMIT 1");
  } catch {
    fail(
      `The ${target} database isn't set up. Run \`pnpm db:migrate:${target}\` first` +
        (target === "remote" ? " (and check database_id in apps/api/wrangler.toml)." : "."),
    );
  }
}

/** Sets a secret on the deployed Worker; the value goes over stdin, never argv. */
export function wranglerSecretPut(name: string, value: string): void {
  run(["secret", "put", name], { input: value });
}

/** Any other Wrangler command, run from apps/api. Returns stdout. */
export { run as wrangler };
