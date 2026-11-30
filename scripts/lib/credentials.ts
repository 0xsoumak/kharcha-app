// Credential setup shared by kharcha:create-user and kharcha:reset-auth:
// the interactive part (PIN, QR, confirm a code) and the SQL that stores the
// result. Hashing comes from @kharcha/api/auth-core, so the Worker accepts
// exactly what the CLI writes.
import {
  emailKey,
  encryptTotpSecret,
  hashBackupCode,
  hashPin,
  newBackupCodes,
  newTotpSecret,
  otpauthUri,
  verifyTotp,
  type AuthSecrets,
} from "@kharcha/api/auth-core";
import { newId } from "@kharcha/db";
import { sqlValue } from "@kharcha/db/seed";
import { DEFAULT_CATEGORIES, LIMITS } from "@kharcha/shared";
import { renderUnicodeCompact } from "uqr";
import { fail } from "./cli.ts";
import { ask, askSecret } from "./prompt.ts";

export interface Credentials {
  pin: string;
  totpSecret: string;
  /** Step of the code that confirmed the authenticator — can't be replayed. */
  totpStep: number;
  backupCodes: string[];
}

/** Asks for a PIN twice, shows the QR, and confirms one code. */
export async function promptCredentials(email: string): Promise<Credentials> {
  let pin: string;
  for (;;) {
    pin = await askSecret(`New ${LIMITS.pinLength}-digit PIN: `);
    if (!/^\d{6}$/.test(pin)) {
      console.log("  The PIN needs exactly 6 digits.");
      continue;
    }
    if ((await askSecret("Same PIN again: ")) === pin) break;
    console.log("  Those didn't match — try again.");
  }

  const totpSecret = newTotpSecret();
  const uri = otpauthUri(totpSecret, email);
  console.log("\nScan this in Ente Auth (or any authenticator app):\n");
  console.log(renderUnicodeCompact(uri, { border: 2 }));
  console.log(`Or enter the key by hand: ${totpSecret.match(/.{1,4}/g)!.join(" ")}`);
  console.log(`otpauth URI: ${uri}\n`);

  for (let tries = 1; ; tries++) {
    const code = (await ask("6-digit code from the app: ")).replace(/[\s-]/g, "");
    const step = /^\d{6}$/.test(code) ? await verifyTotp(totpSecret, code, Date.now(), null) : null;
    if (step !== null) {
      return { pin, totpSecret, totpStep: step, backupCodes: newBackupCodes() };
    }
    if (tries >= 3)
      fail("Codes didn't match three times. Check the phone's clock and start again.");
    console.log("  That code didn't match. Wait for the next one and try again.");
  }
}

export function printBackupCodes(codes: string[]) {
  console.log("\nBackup codes — each works once if you lose your authenticator.");
  console.log("Save them somewhere safe now; they won't be shown again:\n");
  for (let i = 0; i < codes.length; i += 2) console.log(`    ${codes[i]}    ${codes[i + 1] ?? ""}`);
  console.log("");
}

async function credentialColumns(secrets: AuthSecrets, userId: string, c: Credentials) {
  return {
    pinHash: await hashPin(secrets.PIN_PEPPER, userId, c.pin),
    totpEnc: await encryptTotpSecret(secrets.TOTP_ENC_KEY, userId, c.totpSecret),
    backupRows: await Promise.all(
      c.backupCodes.map(
        async (code) =>
          `(${sqlValue(newId("bkc"))}, ${sqlValue(userId)}, ${sqlValue(await hashBackupCode(secrets.TOKEN_HMAC_KEY, userId, code))})`,
      ),
    ),
  };
}

export interface CreateUserSqlInput {
  secrets: AuthSecrets;
  userId: string;
  email: string;
  isDev: boolean;
  /** The dev user can already exist (made by seed-dev) without credentials. */
  exists: boolean;
  credentials: Credentials;
}

/**
 * Creates the user (or fills in a seeded dev user's credentials), their
 * settings row, backup codes, and — for a new real user — the starting
 * categories.
 */
export async function buildCreateUserSql(input: CreateUserSqlInput): Promise<string> {
  const { secrets, userId, email, isDev, exists, credentials: c } = input;
  const id = sqlValue(userId);
  const cols = await credentialColumns(secrets, userId, c);
  const stmts: string[] = [];

  if (exists) {
    stmts.push(
      `UPDATE users SET pin_hash = ${sqlValue(cols.pinHash)}, totp_secret_enc = ${sqlValue(cols.totpEnc)}, ` +
        `totp_last_step = ${c.totpStep}, pin_failures = 0 WHERE id = ${id} AND pin_hash IS NULL;`,
    );
  } else {
    stmts.push(
      `INSERT INTO users (id, email, is_dev, pin_hash, totp_secret_enc, totp_last_step) VALUES ` +
        `(${id}, ${sqlValue(email)}, ${isDev ? 1 : 0}, ${sqlValue(cols.pinHash)}, ${sqlValue(cols.totpEnc)}, ${c.totpStep});`,
    );
  }
  stmts.push(`INSERT OR IGNORE INTO settings (user_id) VALUES (${id});`);
  stmts.push(`DELETE FROM backup_codes WHERE user_id = ${id};`);
  stmts.push(
    `INSERT INTO backup_codes (id, user_id, code_hash) VALUES\n  ${cols.backupRows.join(",\n  ")};`,
  );

  if (!exists && !isDev) {
    const rows = DEFAULT_CATEGORIES.map(
      (cat, i) =>
        `(${sqlValue(newId("cat"))}, ${id}, ${sqlValue(cat.name)}, ${sqlValue(cat.kind)}, ${sqlValue(cat.nature)}, ${sqlValue(cat.emoji)}, ${i})`,
    );
    stmts.push(
      `INSERT INTO categories (id, user_id, name, kind, nature, emoji, sort) VALUES\n  ${rows.join(",\n  ")};`,
    );
  }
  return stmts.join("\n");
}

export interface ResetAuthSqlInput {
  secrets: AuthSecrets;
  userId: string;
  email: string;
  credentials: Credentials;
  now: string;
}

/**
 * "Lost everything": new PIN, authenticator and backup codes; every device
 * revoked, every session and challenge ended, lockouts cleared. Money data is
 * untouched.
 */
export async function buildResetAuthSql(input: ResetAuthSqlInput): Promise<string> {
  const { secrets, userId, email, credentials: c, now } = input;
  const id = sqlValue(userId);
  const cols = await credentialColumns(secrets, userId, c);
  const codeKey = `totp:${await emailKey(secrets.TOKEN_HMAC_KEY, email)}`;
  return [
    `UPDATE users SET pin_hash = ${sqlValue(cols.pinHash)}, totp_secret_enc = ${sqlValue(cols.totpEnc)}, ` +
      `totp_last_step = ${c.totpStep}, pin_failures = 0 WHERE id = ${id};`,
    `DELETE FROM sessions WHERE user_id = ${id};`,
    `DELETE FROM challenges WHERE user_id = ${id};`,
    `UPDATE devices SET revoked_at = ${sqlValue(now)} WHERE user_id = ${id} AND revoked_at IS NULL;`,
    `DELETE FROM auth_attempts WHERE key = ${sqlValue(codeKey)};`,
    `DELETE FROM backup_codes WHERE user_id = ${id};`,
    `INSERT INTO backup_codes (id, user_id, code_hash) VALUES\n  ${cols.backupRows.join(",\n  ")};`,
  ].join("\n");
}
