// The one API client and QueryClient for the Android app. Same shape as the
// web's app/lib/api.ts, but tokens travel as headers (Bearer + device) and
// "online" / "focused" come from NetInfo and AppState.
import { ApiClientError, createApi } from "@kharcha/api-client";
import { DEFAULT_TIMEZONE, todayLocal, type LocalDate } from "@kharcha/shared";
import NetInfo from "@react-native-community/netinfo";
import {
  focusManager,
  MutationCache,
  onlineManager,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { AppState } from "react-native";
import { currentTokens } from "./tokens";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "";

export const api = createApi({ baseUrl: API_URL, tokens: currentTokens });

/* ---------- session ended (expired, revoked, signed out elsewhere) ---------- */

/**
 * Wrong PINs and codes are 401s too (reason "invalid"); only these mean the
 * session is gone. Sign-in and lock-screen calls go straight to `api`, not
 * through the query cache, so their errors never land here.
 */
export const isSessionEnded = (err: unknown) =>
  err instanceof ApiClientError &&
  err.status === 401 &&
  (err.reason === "expired" || err.reason === "untrusted");

let onEnded: ((err: ApiClientError) => void) | null = null;

/** The session store registers here (see session.ts). */
export function setSessionEndedHandler(fn: (err: ApiClientError) => void) {
  onEnded = fn;
}

function handleError(err: unknown) {
  if (isSessionEnded(err)) onEnded?.(err as ApiClientError);
}

/** Client errors (4xx) won't change on retry; network blips and 5xx get two more tries. */
const retry = (failures: number, err: unknown) =>
  !(err instanceof ApiClientError && err.status < 500) && failures < 2;

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleError }),
  mutationCache: new MutationCache({ onError: handleError }),
  defaultOptions: {
    // No polling: refetch when the app comes back to the foreground (free-tier rule).
    queries: { staleTime: 30_000, retry, refetchOnWindowFocus: true },
    // Saves fail straight away when offline (instead of waiting silently), so
    // the form can keep its values and offer "Try again".
    mutations: { retry: false, networkMode: "always" },
  },
});

/* ---------- online + focus, the React Native way ---------- */

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)),
);

focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener("change", (s) => setFocused(s === "active"));
  return () => sub.remove();
});

/* ---------- messages ---------- */

/** True for "couldn't reach the server" (no response at all). */
export const isNetworkError = (err: unknown) =>
  !(err instanceof ApiClientError) && err instanceof Error;

/**
 * What to show for a failed request: the API's own message (written to be
 * shown as-is, field messages first), or `fallback` for network and server errors.
 */
export function errorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiClientError) || err.status >= 500) {
    return !onlineManager.isOnline() ? "You’re offline. Connect and try again." : fallback;
  }
  return Object.values(err.fields)[0] ?? err.message;
}

/* ---------- today, in the user's timezone ---------- */

let timeZone = DEFAULT_TIMEZONE;

/** Set from `/auth/me` once it loads. */
export function setTimeZone(tz: string) {
  timeZone = tz;
}

export function today(): LocalDate {
  return todayLocal(timeZone);
}
