// What the browser remembers about signing in. The session and device
// tokens are HttpOnly cookies the page never sees; this only keeps the last
// email, so a trusted device can open on "Welcome back" (PIN only).
import { ApiClientError } from "@kharcha/api-client";
import { api, queryClient } from "./api";
import { queryKeys } from "@kharcha/api-client/react";

const EMAIL_KEY = "kharcha:email";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const rememberedEmail = () => storage()?.getItem(EMAIL_KEY) ?? null;
export const rememberEmail = (email: string) => storage()?.setItem(EMAIL_KEY, email);
export const forgetEmail = () => storage()?.removeItem(EMAIL_KEY);

/** The signed-in user, from cache or `/auth/me`; null when there's no session. */
export async function currentUser() {
  try {
    return await queryClient.ensureQueryData({ queryKey: queryKeys.me, queryFn: api.auth.me });
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) return null;
    throw err;
  }
}

/** Shown in Settings → Trusted devices, e.g. "Firefox on Windows". */
export function browserName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  return os ? `${browser} on ${os}` : browser;
}
