// Test-only credentials for the throwaway e2e database (apps/web/.e2e, made
// fresh on every run by e2e/server.ts). Nothing here works anywhere else.
import { totpAt, totpStep } from "@kharcha/api/auth-core";

export const PORT = 8788;
export const BASE_URL = `http://localhost:${PORT}`;

export interface E2eUser {
  email: string;
  pin: string;
  /** Base32 authenticator secret, so tests can make real codes. */
  totpSecret: string;
  isDev: boolean;
}

/** Seeded with ≈3 cycles of dev data; shows the DEV badge. */
export const DEV_USER: E2eUser = {
  email: "dev@kharcha.local",
  pin: "482916",
  totpSecret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  isDev: true,
};

/** A real (non-dev) user with the default categories and no entries. */
export const NEW_USER: E2eUser = {
  email: "new@kharcha.test",
  pin: "739204",
  totpSecret: "KRSXG5CTMVRXEZLUKRSXG5CTMVRXEZLU",
  isDev: false,
};

/** The current authenticator code (each 30-second code works once per user). */
export const totpCode = (user: E2eUser) => totpAt(user.totpSecret, Date.now());

/** Waits for the next 30-second step, for a second code sign-in by the same user. */
export async function nextTotpCode(user: E2eUser) {
  const step = totpStep(Date.now());
  while (totpStep(Date.now()) === step) await new Promise((r) => setTimeout(r, 250));
  return totpCode(user);
}
