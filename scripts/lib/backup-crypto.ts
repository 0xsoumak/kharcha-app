// Backup file format: gzip the SQL dump, then AES-256-GCM it.
//
//   "KHB1" (4 bytes) | IV (12) | ciphertext | auth tag (16)
//
// The key is BACKUP_ENCRYPTION_KEY: 32 random bytes, base64. GCM authenticates
// the whole file, so a corrupted or tampered backup fails to decrypt instead
// of restoring garbage.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("KHB1");
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function parseBackupKey(value: string | undefined): Buffer {
  const key = Buffer.from((value ?? "").trim(), "base64");
  if (key.length !== 32) {
    throw new Error(
      "BACKUP_ENCRYPTION_KEY must be 32 random bytes in base64 (make one with `pnpm kharcha:backup key`).",
    );
  }
  return key;
}

export function newBackupKey(): string {
  return randomBytes(32).toString("base64");
}

export function encryptBackup(plain: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(gzipSync(plain)), cipher.final()]);
  return Buffer.concat([MAGIC, iv, body, cipher.getAuthTag()]);
}

export function decryptBackup(file: Buffer, key: Buffer): Buffer {
  if (file.length < MAGIC.length + IV_BYTES + TAG_BYTES || !file.subarray(0, 4).equals(MAGIC)) {
    throw new Error("Not a Kharcha backup file.");
  }
  const iv = file.subarray(4, 4 + IV_BYTES);
  const tag = file.subarray(file.length - TAG_BYTES);
  const body = file.subarray(4 + IV_BYTES, file.length - TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);
  try {
    return gunzipSync(Buffer.concat([decipher.update(body), decipher.final()]));
  } catch {
    throw new Error("Couldn't decrypt: wrong key, or the file is damaged.");
  }
}

/**
 * `wrangler d1 export` writes each table's CREATE then its rows, in its own
 * table order, so rows can arrive before the table they reference exists
 * (backup_codes before users) and D1 refuses them. Indexes come last too, but
 * a composite foreign key (sessions → devices) needs its parent’s unique
 * index before any row goes in. So: every CREATE TABLE (a block from
 * `CREATE TABLE` to a line that is just `);`), then every CREATE INDEX, then
 * the rest in order. A table whose parent is created later is fine in SQLite.
 */
export function restorableDump(sql: string): string {
  const lines = sql.split("\n");
  const head: string[] = [];
  const tables: string[] = [];
  const indexes: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^CREATE TABLE /i.test(line)) {
      let j = i;
      while (j < lines.length && !(lines[j] === ");" || (j === i && line.trimEnd().endsWith(");"))))
        j++;
      tables.push(...lines.slice(i, j + 1));
      i = j;
    } else if (/^CREATE (UNIQUE )?INDEX /i.test(line)) {
      indexes.push(line);
    } else if (/^PRAGMA /i.test(line) && tables.length === 0 && rest.length === 0) {
      head.push(line);
    } else {
      rest.push(line);
    }
  }
  return [...head, ...tables, ...indexes, ...rest].join("\n");
}
