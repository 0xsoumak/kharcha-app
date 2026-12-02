// Signed in or not, and locked or not — one small store the root layout
// reads to pick between sign-in, the lock screen and the app.
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { queryClient, setSessionEndedHandler } from "./api";
import { clearSession, forgetDevice, loadTokens, saveSignIn } from "./tokens";

export interface SessionState {
  status: "loading" | "signedOut" | "signedIn";
  /** Signed in, but the app lock (fingerprint or PIN) hasn't been passed yet. */
  locked: boolean;
  /** Shown once on the sign-in screen, e.g. why the user was signed out. */
  notice?: string;
}

let state: SessionState = { status: "loading", locked: false };
const listeners = new Set<() => void>();

function set(next: Partial<SessionState>) {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useSession = () => useSyncExternalStore(subscribe, () => state);
export const getSession = () => state;

/** At launch. A saved session always starts locked. */
export async function bootSession() {
  const t = await loadTokens();
  set({ status: t.session ? "signedIn" : "signedOut", locked: !!t.session });
}

export async function startSession(email: string, tokens: { device: string; session: string }) {
  await saveSignIn(email, tokens);
  // Anything cached belonged to the signed-out state.
  queryClient.clear();
  set({ status: "signedIn", locked: false, notice: undefined });
}

/** After a new session from the lock screen's PIN: same user, fresh tokens. */
export async function renewSession(email: string, tokens: { device: string; session: string }) {
  await saveSignIn(email, tokens);
  set({ locked: false });
}

/**
 * Ends the session on this phone. `forget` also drops the device token and
 * email (this phone was revoked), so the next sign-in starts from the email.
 */
export async function endSession({
  forget = false,
  notice,
}: { forget?: boolean; notice?: string } = {}) {
  if (state.status !== "signedIn") return;
  set({ status: "signedOut", locked: false, notice });
  await (forget ? forgetDevice() : clearSession());
  void queryClient.cancelQueries();
  queryClient.clear();
}

export const clearNotice = () => set({ notice: undefined });

// Any query or save that finds the session gone → sign-in ("Welcome back" if still trusted).
setSessionEndedHandler(() => {
  void endSession({ notice: "You were signed out. Sign in again to continue." });
});

/* ---------- app lock ---------- */

export const unlock = () => set({ locked: false });

let autoLockMs = 60_000;
/** From the account's settings (`autoLockSeconds`, 0 = immediately). */
export function setAutoLockSeconds(seconds: number) {
  autoLockMs = seconds * 1000;
}

/**
 * The fingerprint prompt can briefly background the app on some phones;
 * the lock screen sets this while it's open so that doesn't count.
 */
let authenticating = false;
export function setAuthenticating(on: boolean) {
  authenticating = on;
}

let backgroundAt: number | null = null;
AppState.addEventListener("change", (s) => {
  if (s === "background") {
    if (!authenticating) backgroundAt = Date.now();
    return;
  }
  if (s !== "active" || backgroundAt == null) return;
  const away = Date.now() - backgroundAt;
  backgroundAt = null;
  if (state.status === "signedIn" && !state.locked && away >= autoLockMs) set({ locked: true });
});
