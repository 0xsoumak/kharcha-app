import { describe, expect, it } from "vitest";
import {
  decryptBackup,
  encryptBackup,
  newBackupKey,
  parseBackupKey,
  restorableDump,
} from "./backup-crypto.ts";

const sql = Buffer.from("CREATE TABLE t(x);\nINSERT INTO t VALUES (1);\n".repeat(50));

describe("backup crypto", () => {
  const key = parseBackupKey(newBackupKey());

  it("round-trips and compresses", () => {
    const enc = encryptBackup(sql, key);
    expect(enc.subarray(0, 4).toString()).toBe("KHB1");
    expect(enc.length).toBeLessThan(sql.length);
    expect(decryptBackup(enc, key).equals(sql)).toBe(true);
  });

  it("uses a fresh IV each time", () => {
    expect(encryptBackup(sql, key).equals(encryptBackup(sql, key))).toBe(false);
  });

  it("rejects the wrong key and any tampering", () => {
    const enc = encryptBackup(sql, key);
    expect(() => decryptBackup(enc, parseBackupKey(newBackupKey()))).toThrow(/wrong key/);
    const flipped = Buffer.from(enc);
    flipped[20]! ^= 1;
    expect(() => decryptBackup(flipped, key)).toThrow(/wrong key|damaged/);
    expect(() => decryptBackup(Buffer.from("nope"), key)).toThrow(/Not a Kharcha backup/);
  });

  it("only accepts a 32-byte base64 key", () => {
    expect(() => parseBackupKey(undefined)).toThrow(/32 random bytes/);
    expect(() => parseBackupKey(Buffer.alloc(16).toString("base64"))).toThrow(/32 random bytes/);
  });
});

describe("restorableDump", () => {
  it("puts tables, then indexes, above the rows, keeping the rest in order", () => {
    const dump = [
      "PRAGMA defer_foreign_keys=TRUE;",
      "CREATE TABLE `codes` (",
      "\t`user_id` text,",
      "\tFOREIGN KEY (`user_id`) REFERENCES `users`(`id`)",
      ");",
      "INSERT INTO \"codes\" VALUES('u1');",
      "CREATE TABLE `users` (",
      "\t`id` text PRIMARY KEY",
      ");",
      "INSERT INTO \"users\" VALUES('u1');",
      "CREATE TABLE t(x);",
      "CREATE INDEX `codes_user` ON `codes` (`user_id`);",
      "",
    ].join("\n");
    expect(restorableDump(dump).split("\n")).toEqual([
      "PRAGMA defer_foreign_keys=TRUE;",
      "CREATE TABLE `codes` (",
      "\t`user_id` text,",
      "\tFOREIGN KEY (`user_id`) REFERENCES `users`(`id`)",
      ");",
      "CREATE TABLE `users` (",
      "\t`id` text PRIMARY KEY",
      ");",
      "CREATE TABLE t(x);",
      "CREATE INDEX `codes_user` ON `codes` (`user_id`);",
      "INSERT INTO \"codes\" VALUES('u1');",
      "INSERT INTO \"users\" VALUES('u1');",
      "",
    ]);
  });
});
