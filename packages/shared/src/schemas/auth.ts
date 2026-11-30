import { z } from "zod";
import { AUTH_ERROR_REASONS, DEVICE_PLATFORMS, LIMITS } from "../constants";
import {
  backupCodeSchema,
  emailSchema,
  idSchema,
  pinSchema,
  timestampSchema,
  totpCodeSchema,
} from "./common";
import { settingsSchema } from "./settings";

/* ---------- sign-in ---------- */

/** POST /auth/start. The answer never reveals whether the email exists. */
export const authStartSchema = z.object({ email: emailSchema });
export const authStartResultSchema = z.object({ next: z.enum(["totp", "pin"]) });

/** Why an authenticator code is being checked: to sign in, or to reset a forgotten PIN. */
export const authPurposeSchema = z.enum(["signin", "reset"]);
export type AuthPurpose = z.infer<typeof authPurposeSchema>;

/** POST /auth/totp */
export const authTotpSchema = z.object({
  email: emailSchema,
  code: totpCodeSchema,
  purpose: authPurposeSchema.default("signin"),
});

/** POST /auth/backup-code — single use; the next step forces an authenticator re-link. */
export const authBackupCodeSchema = z.object({ email: emailSchema, code: backupCodeSchema });

/** Result of /auth/totp and /auth/backup-code: a short-lived token for the PIN step. */
export const challengeResultSchema = z.object({ challenge: z.string().min(1) });

/** Describes the device being trusted when a sign-in finishes. */
const deviceInfo = {
  /** Shown in the devices list, e.g. "Pixel 8" or "Firefox on Windows". */
  deviceName: z.string().trim().max(60).optional(),
  /** "android" gets tokens in the response body; "web" gets HttpOnly cookies. */
  platform: z.enum(DEVICE_PLATFORMS).default("web"),
};

/**
 * POST /auth/pin — with a challenge (new device) or from a trusted device.
 * A trusted device is proven by its cookie (web) or `X-Kharcha-Device` header (Android).
 */
export const authPinSchema = z.object({
  email: emailSchema,
  challenge: z.string().min(1).optional(),
  pin: pinSchema,
  ...deviceInfo,
});

export const authPinResultSchema = z.object({
  /** Signed in with a backup code: the client must re-link an authenticator next. */
  relinkRequired: z.boolean(),
  /** Android only (web gets HttpOnly cookies instead). */
  tokens: z.object({ device: z.string(), session: z.string() }).optional(),
});

/** POST /auth/pin/reset — after an authenticator code with purpose "reset" (Forgot PIN). */
export const pinResetSchema = z.object({
  challenge: z.string().min(1),
  newPin: pinSchema,
  ...deviceInfo,
});

/** GET /auth/me */
export const meSchema = z.object({
  id: idSchema,
  email: z.email(),
  isDev: z.boolean(),
  settings: settingsSchema,
});

/** Machine-readable reasons on auth failures, so clients can pick the right screen. */
export const authErrorReasonSchema = z.enum(AUTH_ERROR_REASONS);

/* ---------- devices + security settings ---------- */

export const deviceSchema = z.object({
  id: idSchema,
  name: z.string(),
  platform: z.enum(DEVICE_PLATFORMS),
  lastSeenAt: timestampSchema,
  trustedUntil: timestampSchema,
  /** The device making this request. */
  current: z.boolean(),
});

/** DELETE /devices/:id */
export const revokeDeviceResultSchema = z.object({
  /** True when the revoked device was this one: the client is now signed out. */
  signedOut: z.boolean(),
});

/** POST /security/pin */
export const changePinSchema = z
  .object({ currentPin: pinSchema, newPin: pinSchema })
  .refine((p) => p.currentPin !== p.newPin, {
    error: "Pick a PIN different from your current one.",
    path: ["newPin"],
  });

/** POST /security/backup-codes — needs the PIN; returns fresh codes once. */
export const regenerateBackupCodesSchema = z.object({ pin: pinSchema });
export const backupCodesResultSchema = z.object({
  codes: z.array(z.string()).length(LIMITS.backupCodeCount),
});
/** GET /security/backup-codes — how many unused codes are left. */
export const backupCodesLeftSchema = z.object({ remaining: z.int().nonnegative() });

/**
 * POST /security/totp/relink — start: a new secret to scan. `pending` is an
 * encrypted, short-lived copy of the secret to send back with the confirm
 * code; the old authenticator keeps working until then.
 */
export const relinkStartResultSchema = z.object({
  secret: z.string(),
  uri: z.string(),
  pending: z.string(),
});
/** POST /security/totp/relink/confirm — proves the new app works. */
export const relinkConfirmSchema = z.object({ pending: z.string().min(1), code: totpCodeSchema });

/** Plain success for endpoints with nothing else to return. */
export const okSchema = z.object({ ok: z.literal(true) });

export type Me = z.infer<typeof meSchema>;
export type Device = z.infer<typeof deviceSchema>;
export type AuthErrorReason = z.infer<typeof authErrorReasonSchema>;

export type AuthTotpInput = z.input<typeof authTotpSchema>;
export type AuthBackupCodeInput = z.input<typeof authBackupCodeSchema>;
export type AuthPinInput = z.input<typeof authPinSchema>;
export type PinResetInput = z.input<typeof pinResetSchema>;
