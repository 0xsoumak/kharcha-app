// Every auth timing and limit in one place (architecture.md §9).
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const POLICY = {
  /** TOTP/backup code → PIN step. */
  challengeTtlMs: 5 * MIN,
  /** Time to scan the new QR and confirm a code when re-linking. */
  relinkTtlMs: 10 * MIN,

  /** A device stays trusted (PIN-only sign-in) this long after its last use. */
  deviceTrustMs: 180 * DAY,
  /** Refresh last_seen/trust at most this often, to save D1 writes. */
  deviceRefreshMs: HOUR,

  web: {
    sessionMs: 12 * HOUR,
    idleMs: 30 * MIN,
    /** Push the idle deadline forward at most once a minute. */
    idleRefreshMs: MIN,
  },
  android: {
    /** App access is gated by the local fingerprint/PIN lock instead. */
    sessionMs: 30 * DAY,
  },

  /** Wrong PINs (per user) before the device loses trust. */
  pinMaxFailures: 5,
  /** Wrong authenticator/backup codes (per email) in `windowMs` → cooldown. */
  totp: { max: 5, windowMs: 15 * MIN, cooldownMs: 15 * MIN },
  /** Requests to the sign-in endpoints per IP. A sign-in is 2–3 requests. */
  ip: { max: 30, windowMs: 15 * MIN, cooldownMs: 15 * MIN },
} as const;

export interface RateLimit {
  max: number;
  windowMs: number;
  cooldownMs: number;
}
