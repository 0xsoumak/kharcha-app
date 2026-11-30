// Web Crypto primitives used by the Worker and the CLI (Node has the same
// `crypto.subtle`). Everything here is cheap — HMAC and AES-GCM are a few
// microseconds — so auth stays well inside the Workers 10 ms CPU limit.

const enc = new TextEncoder();
const dec = new TextDecoder();

/* ---------- encoding ---------- */

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Accepts both base64url and standard base64 (secrets are usually pasted as the latter). */
export function b64Decode(s: string): Uint8Array<ArrayBuffer> {
  const std = s.trim().replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** 32 random bytes, base64url — device, session and challenge tokens. */
export function randomToken(): string {
  return b64urlEncode(randomBytes(32));
}

/* ---------- HMAC-SHA256 ---------- */

// Importing a key costs more than using it; secrets never change within an isolate.
// Spelled this way so the file typechecks under both Workers and Node types.
type Key = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

const hmacKeys = new Map<string, Promise<Key>>();

function hmacKey(secret: string): Promise<Key> {
  let key = hmacKeys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    hmacKeys.set(secret, key);
  }
  return key;
}

/** HMAC-SHA256(secret, data) as base64url. */
export async function hmac(secret: string, data: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data));
  return b64urlEncode(new Uint8Array(sig));
}

/** Compares two strings without an early exit, so timing doesn't leak how much matched. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/* ---------- AES-256-GCM ---------- */

const aesKeys = new Map<string, Promise<Key>>();

function aesKey(secretB64: string): Promise<Key> {
  let key = aesKeys.get(secretB64);
  if (!key) {
    const raw = b64Decode(secretB64);
    if (raw.length !== 32) throw new Error("TOTP_ENC_KEY must be 32 bytes, base64-encoded.");
    key = crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    aesKeys.set(secretB64, key);
  }
  return key;
}

/**
 * Encrypts `plaintext` as `v1.<iv>.<ciphertext>`. `context` is bound as
 * additional data (e.g. the user id), so a ciphertext copied onto another
 * row won't decrypt.
 */
export async function encrypt(keyB64: string, plaintext: string, context: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(context) },
    await aesKey(keyB64),
    enc.encode(plaintext),
  );
  return `v1.${b64urlEncode(iv)}.${b64urlEncode(new Uint8Array(ct))}`;
}

/** Null when the payload is malformed, tampered with, or for another context. */
export async function decrypt(
  keyB64: string,
  payload: string,
  context: string,
): Promise<string | null> {
  const [v, iv, ct] = payload.split(".");
  if (v !== "v1" || !iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64Decode(iv), additionalData: enc.encode(context) },
      await aesKey(keyB64),
      b64Decode(ct),
    );
    return dec.decode(pt);
  } catch {
    return null;
  }
}
