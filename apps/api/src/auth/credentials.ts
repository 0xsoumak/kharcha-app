// How each secret is derived and stored. Shared by the Worker and the CLI
// (`pnpm kharcha:create-user`), which must produce byte-identical hashes.
// See architecture.md §9.
import { LIMITS } from "@kharcha/shared";
import { b64urlEncode, decrypt, encrypt, hmac, randomBytes, safeEqual } from "./crypto";

/** The three Worker secrets (`wrangler secret put`, or `apps/api/.dev.vars` locally). */
export interface AuthSecrets {
  PIN_PEPPER: string;
  TOTP_ENC_KEY: string;
  TOKEN_HMAC_KEY: string;
}
export const SECRET_NAMES = ["PIN_PEPPER", "TOTP_ENC_KEY", "TOKEN_HMAC_KEY"] as const;

/** Fresh random values for all three secrets (32 bytes each, base64url). */
export function newSecrets(): AuthSecrets {
  return {
    PIN_PEPPER: b64urlEncode(randomBytes(32)),
    TOTP_ENC_KEY: b64urlEncode(randomBytes(32)),
    TOKEN_HMAC_KEY: b64urlEncode(randomBytes(32)),
  };
}

/* ---------- PIN ---------- */

/**
 * HMAC-SHA256(PIN_PEPPER, user_id ‖ pin). A slow hash adds nothing for a
 * 6-digit PIN; the protection is the server-side pepper plus lockouts.
 */
export const hashPin = (pepper: string, userId: string, pin: string) =>
  hmac(pepper, `pin:${userId}:${pin}`);

/** Constant-time check. A user without a PIN yet never matches. */
export async function checkPin(
  pepper: string,
  userId: string,
  pin: string,
  storedHash: string | null,
): Promise<boolean> {
  const hash = await hashPin(pepper, userId, pin);
  return storedHash !== null && safeEqual(hash, storedHash);
}

/* ---------- tokens ---------- */

/** Device, session and challenge tokens are stored only as this. */
export const hashToken = (key: string, token: string) => hmac(key, `token:${token}`);

/**
 * Stable, non-reversible id for an email — used for lockout counters
 * (`totp:<this>`, which behave the same for unknown emails) and the device
 * cookie name. Never stores the email itself.
 */
export async function emailKey(key: string, email: string): Promise<string> {
  return (await hmac(key, `email:${email}`)).slice(0, 16);
}

/* ---------- TOTP secret ---------- */

export const encryptTotpSecret = (key: string, userId: string, secret: string) =>
  encrypt(key, secret, `totp:${userId}`);

export const decryptTotpSecret = (key: string, userId: string, payload: string) =>
  decrypt(key, payload, `totp:${userId}`);

/* ---------- backup codes ---------- */

// No 0/O, 1/I: codes get read off paper. 32 symbols, so `byte % 32` is unbiased.
const BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Fresh codes shown as XXXX-XXXX. */
export function newBackupCodes(count: number = LIMITS.backupCodeCount): string[] {
  return Array.from({ length: count }, () => {
    const chars = [...randomBytes(LIMITS.backupCodeLength)].map((b) => BACKUP_ALPHABET[b % 32]);
    return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
  });
}

/** Same rule as `backupCodeSchema`: uppercase, letters and digits only. */
export const normalizeBackupCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const hashBackupCode = (key: string, userId: string, code: string) =>
  hmac(key, `backup:${userId}:${normalizeBackupCode(code)}`);
