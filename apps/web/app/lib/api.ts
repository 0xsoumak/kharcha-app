// The one API client and QueryClient for the web app. Same origin as the
// Worker, so the session lives in HttpOnly cookies and nothing here sees it.
import { ApiClientError, createApi } from "@kharcha/api-client";
import { DEFAULT_TIMEZONE, todayLocal, type LocalDate } from "@kharcha/shared";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

export const api = createApi();

/* ---------- session ended (expired, revoked, signed out elsewhere) ---------- */

type Listener = () => void;
const sessionListeners = new Set<Listener>();

/** Called once when any request finds the session gone. Returns an unsubscribe. */
export function onSessionEnded(fn: Listener): () => void {
  sessionListeners.add(fn);
  return () => sessionListeners.delete(fn);
}

/**
 * Wrong PINs and codes are 401s too (reason "invalid"); only these mean the
 * session is gone. Sign-in and security calls go straight to `api`, not
 * through the query cache, so their errors never land here.
 */
export const isSessionEnded = (err: unknown) =>
  err instanceof ApiClientError &&
  err.status === 401 &&
  (err.reason === "expired" || err.reason === "untrusted");

/**
 * Ends the app session if `err` says it's gone. The query cache calls this
 * for every failure; direct `api` calls (e.g. a 5th wrong PIN in Settings) call it themselves.
 */
export function handleError(err: unknown) {
  if (isSessionEnded(err)) endSession();
}

/**
 * Once per session: drop every cached query and (with `notify`) tell the
 * shell to go to sign-in. Screens still mounted may refetch and get more
 * 401s on the way out; those are ignored until `sessionStarted()`.
 */
let ended = false;
export function endSession({ notify = true }: { notify?: boolean } = {}) {
  if (ended) return;
  ended = true;
  void queryClient.cancelQueries();
  queryClient.clear();
  if (notify) sessionListeners.forEach((fn) => fn());
}

/** After a successful sign-in. */
export function sessionStarted() {
  ended = false;
}

/** Client errors (4xx) won't change on retry; network blips and 5xx get two more tries. */
const retry = (failures: number, err: unknown) =>
  !(err instanceof ApiClientError && err.status < 500) && failures < 2;

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleError }),
  mutationCache: new MutationCache({ onError: handleError }),
  defaultOptions: {
    // No polling: refetch on focus/action only (free-tier rule).
    queries: { staleTime: 30_000, retry, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});

/* ---------- messages ---------- */

/**
 * What to show for a failed request: the API's own message (they're written
 * to be shown as-is, field messages first), or `fallback` for network and
 * server errors.
 */
export function errorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiClientError) || err.status >= 500) return fallback;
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
