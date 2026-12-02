import { describe, expect, it } from "vitest";
import {
  b64Decode,
  b64urlEncode,
  base32Decode,
  base32Encode,
  checkPin,
  decrypt,
  decryptTotpSecret,
  encrypt,
  encryptTotpSecret,
  hashBackupCode,
  hashPin,
  hashToken,
  hotp,
  newBackupCodes,
  newSecrets,
  otpauthUri,
  randomToken,
  safeEqual,
  totpAt,
  verifyTotp,
} from "./core";

// RFC 6238 appendix B, SHA-1 seed "12345678901234567890" (last 6 of the 8-digit values).
const RFC_SECRET = base32Encode(new TextEncoder().encode("12345678901234567890"));
const RFC_VECTORS: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
  [20000000000, "353130"],
];

describe("TOTP", () => {
  it("matches the RFC 6238 test vectors", async () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (const [t, code] of RFC_VECTORS) expect(await totpAt(RFC_SECRET, t * 1000)).toBe(code);
  });

  it("matches the RFC 4226 HOTP vectors", async () => {
    expect(await hotp(RFC_SECRET, 0)).toBe("755224");
    expect(await hotp(RFC_SECRET, 9)).toBe("520489");
  });

  it("accepts ±1 step of drift and returns the matched step", async () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    for (const d of [-1, 0, 1]) {
      expect(await verifyTotp(RFC_SECRET, await hotp(RFC_SECRET, step + d), now, null)).toBe(
        step + d,
      );
    }
    expect(await verifyTotp(RFC_SECRET, await hotp(RFC_SECRET, step + 2), now, null)).toBeNull();
    expect(await verifyTotp(RFC_SECRET, await hotp(RFC_SECRET, step - 2), now, null)).toBeNull();
  });

  it("rejects a step at or before the last accepted one (replay)", async () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    const code = await hotp(RFC_SECRET, step);
    expect(await verifyTotp(RFC_SECRET, code, now, step - 1)).toBe(step);
    expect(await verifyTotp(RFC_SECRET, code, now, step)).toBeNull();
    expect(
      await verifyTotp(RFC_SECRET, await hotp(RFC_SECRET, step - 1), now, step - 1),
    ).toBeNull();
  });

  it("round-trips base32 and builds an otpauth URI", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 7, 9]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    const uri = otpauthUri("ABC234", "me@example.com");
    expect(uri).toMatch(/^otpauth:\/\/totp\/Kharcha%3Ame%40example\.com\?/);
    expect(uri).toContain("secret=ABC234");
    expect(uri).toContain("issuer=Kharcha");
  });
});

describe("secrets and hashes", () => {
  const s = newSecrets();

  it("hashes PINs per user and checks them", async () => {
    const h = await hashPin(s.PIN_PEPPER, "usr_a", "123456");
    expect(h).not.toContain("123456");
    expect(await checkPin(s.PIN_PEPPER, "usr_a", "123456", h)).toBe(true);
    expect(await checkPin(s.PIN_PEPPER, "usr_a", "123457", h)).toBe(false);
    // Same PIN, other user → other hash; other pepper → no match.
    expect(await hashPin(s.PIN_PEPPER, "usr_b", "123456")).not.toBe(h);
    expect(await checkPin(newSecrets().PIN_PEPPER, "usr_a", "123456", h)).toBe(false);
    expect(await checkPin(s.PIN_PEPPER, "usr_a", "123456", null)).toBe(false);
  });

  it("makes 32-byte random tokens and stores only their HMAC", async () => {
    const t = randomToken();
    expect(b64Decode(t)).toHaveLength(32);
    expect(randomToken()).not.toBe(t);
    const h = await hashToken(s.TOKEN_HMAC_KEY, t);
    expect(h).not.toBe(t);
    expect(await hashToken(s.TOKEN_HMAC_KEY, t)).toBe(h);
  });

  it("encrypts the TOTP secret bound to its user", async () => {
    const enc = await encryptTotpSecret(s.TOTP_ENC_KEY, "usr_a", RFC_SECRET);
    expect(enc).not.toContain(RFC_SECRET);
    expect(await decryptTotpSecret(s.TOTP_ENC_KEY, "usr_a", enc)).toBe(RFC_SECRET);
    // Copied to another user's row, or tampered with → doesn't decrypt.
    expect(await decryptTotpSecret(s.TOTP_ENC_KEY, "usr_b", enc)).toBeNull();
    const [v, iv, ct] = enc.split(".");
    const flipped = b64urlEncode(b64Decode(ct!).map((b, i) => (i === 0 ? b ^ 1 : b)));
    expect(await decrypt(s.TOTP_ENC_KEY, `${v}.${iv}.${flipped}`, "totp:usr_a")).toBeNull();
    expect(await decrypt(s.TOTP_ENC_KEY, "garbage", "x")).toBeNull();
    // A fresh IV each time.
    expect(await encrypt(s.TOTP_ENC_KEY, "x", "c")).not.toBe(
      await encrypt(s.TOTP_ENC_KEY, "x", "c"),
    );
  });

  it("makes 8 readable backup codes and hashes them case- and dash-insensitively", async () => {
    const codes = newBackupCodes();
    expect(codes).toHaveLength(8);
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(new Set(codes).size).toBe(8);
    const h = await hashBackupCode(s.TOKEN_HMAC_KEY, "usr_a", "ABCD-EFGH");
    expect(await hashBackupCode(s.TOKEN_HMAC_KEY, "usr_a", "abcdefgh")).toBe(h);
    expect(await hashBackupCode(s.TOKEN_HMAC_KEY, "usr_b", "ABCD-EFGH")).not.toBe(h);
  });

  it("compares strings safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("CPU cost", () => {
  // The Workers free plan allows 10 ms CPU per request. A PIN sign-in does
  // about this much crypto: token/email/PIN HMACs, a TOTP decrypt + 3 HOTPs.
  it("keeps the crypto in a sign-in request well under 10 ms", async () => {
    const s = newSecrets();
    const enc = await encryptTotpSecret(s.TOTP_ENC_KEY, "usr_a", RFC_SECRET);
    const pinHash = await hashPin(s.PIN_PEPPER, "usr_a", "123456");
    const oneRequest = async () => {
      await hashToken(s.TOKEN_HMAC_KEY, randomToken());
      await hashToken(s.TOKEN_HMAC_KEY, randomToken());
      await checkPin(s.PIN_PEPPER, "usr_a", "123456", pinHash);
      const secret = await decryptTotpSecret(s.TOTP_ENC_KEY, "usr_a", enc);
      await verifyTotp(secret!, "000000", Date.now(), null);
    };
    await oneRequest(); // warm-up (key imports are cached per isolate)
    // Wall-clock time also counts other test files running in parallel, so
    // take the fastest of a few batches: that's the closest to pure CPU.
    const batches = Array.from({ length: 5 }, () => 40);
    const perRequest: number[] = [];
    for (const runs of batches) {
      const t0 = performance.now();
      for (let i = 0; i < runs; i++) await oneRequest();
      perRequest.push((performance.now() - t0) / runs);
    }
    expect(Math.min(...perRequest)).toBeLessThan(5); // half the 10 ms budget
  });
});
