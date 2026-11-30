// pnpm kharcha:backup --new-key
// pnpm kharcha:backup --encrypt dump.sql --out dump.sql.khb
// pnpm kharcha:backup --decrypt dump.sql.khb --out dump.sql
// pnpm kharcha:backup --check dump.sql.khb
//
// Encrypted D1 backups (format: scripts/lib/backup-crypto.ts). The key comes
// from BACKUP_ENCRYPTION_KEY. backup.yml uses --encrypt; you use the rest.
//
//   --new-key  print a fresh key for the GitHub `production` environment.
//              Keep a copy in your password manager: backups can't be read without it.
//   --decrypt  writes SQL that imports into an empty D1 (tables first, then rows).
//   --check    decrypt, load into a throwaway local D1 and count rows per
//              table — proves a backup restores. Touches nothing else.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  decryptBackup,
  encryptBackup,
  newBackupKey,
  parseBackupKey,
  restorableDump,
} from "./lib/backup-crypto.ts";
import { cliArgs, fail } from "./lib/cli.ts";
import { DATABASE, wrangler } from "./lib/wrangler.ts";

const args = cliArgs({
  "new-key": { type: "boolean", default: false },
  encrypt: { type: "string" },
  decrypt: { type: "string" },
  check: { type: "string" },
  out: { type: "string" },
});

if (args["new-key"]) {
  console.log(newBackupKey());
  process.exit(0);
}

const modes = [args.encrypt, args.decrypt, args.check].filter(Boolean).length;
if (modes !== 1) fail("Pass exactly one of --new-key, --encrypt, --decrypt or --check.");

let key: Buffer;
try {
  key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
} catch (e) {
  fail((e as Error).message);
}

/** The decrypted dump, reordered so it imports into an empty D1. */
function decryptFile(path: string): string {
  try {
    return restorableDump(decryptBackup(readFileSync(path), key).toString("utf8"));
  } catch (e) {
    fail(`${path}: ${(e as Error).message}`);
  }
}

if (args.encrypt) {
  if (!args.out) fail("--encrypt needs --out");
  writeFileSync(args.out, encryptBackup(readFileSync(args.encrypt), key));
  console.log(`✓ Encrypted ${args.encrypt} → ${args.out}`);
} else if (args.decrypt) {
  if (!args.out) fail("--decrypt needs --out");
  writeFileSync(args.out, decryptFile(args.decrypt), { mode: 0o600 });
  console.log(`✓ Decrypted ${args.decrypt} → ${args.out} (plain SQL: delete it when done)`);
} else if (args.check) {
  const sql = decryptFile(args.check);
  const dir = mkdtempSync(join(tmpdir(), "kharcha-restore-"));
  try {
    const file = join(dir, "dump.sql");
    writeFileSync(file, sql);
    const persist = ["--local", "--persist-to", join(dir, "state")];
    wrangler(["d1", "execute", DATABASE, ...persist, "--yes", "--file", file]);
    const query = (q: string) =>
      (
        JSON.parse(wrangler(["d1", "execute", DATABASE, ...persist, "--json", "--command", q])) as {
          results: Record<string, unknown>[];
        }[]
      ).flatMap((r) => r.results);
    const tables = query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    ).map((r) => String(r.name));
    if (!tables.includes("users"))
      fail("Restored, but there's no users table — not a Kharcha backup?");
    console.log(`✓ ${resolve(args.check)} restores cleanly:\n`);
    for (const t of tables) {
      const [row] = query(`SELECT COUNT(*) AS n FROM "${t.replace(/"/g, '""')}"`);
      console.log(`  ${t.padEnd(28)} ${String(row?.n ?? 0).padStart(7)}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
