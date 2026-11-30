// Typed Hono RPC client. Route types come straight from the Worker's
// `AppType`, so a changed endpoint breaks the client at compile time — no
// codegen step.
import type { AppType } from "@kharcha/api";
import type { ApiError } from "@kharcha/shared";
import { hc } from "hono/client";

export interface ClientOptions {
  /** Origin the API lives on. Web: "" (same origin). Android: EXPO_PUBLIC_API_URL. */
  baseUrl?: string;
  /** Android: session and device tokens, sent as headers instead of cookies. */
  tokens?: () => { session?: string; device?: string } | undefined;
  /** Swap the transport (tests). */
  fetch?: typeof fetch;
}

export function createClient({ baseUrl = "", tokens, fetch: fetchImpl }: ClientOptions = {}) {
  return hc<AppType>(baseUrl || "/", {
    fetch: fetchImpl,
    init: { credentials: "same-origin" },
    headers: () => {
      // CSRF: the API refuses mutating requests without it.
      const h: Record<string, string> = { "X-Kharcha": "1" };
      const t = tokens?.();
      if (t?.session) h.Authorization = `Bearer ${t.session}`;
      if (t?.device) h["X-Kharcha-Device"] = t.device;
      return h;
    },
  });
}
export type Client = ReturnType<typeof createClient>;

/** A non-2xx response, carrying the API's structured error body. */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiError["error"]["code"];
  readonly fields: Record<string, string>;
  readonly reason: ApiError["error"]["reason"];
  readonly remaining: number | undefined;
  readonly retryAt: string | undefined;
  readonly requestId: string | undefined;

  constructor(status: number, body: ApiError["error"]) {
    super(body.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = body.code;
    this.fields = body.fields ?? {};
    this.reason = body.reason;
    this.remaining = body.remaining;
    this.retryAt = body.retryAt;
    this.requestId = body.requestId;
  }
}

const isApiError = (v: unknown): v is ApiError =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as ApiError).error?.code === "string" &&
  typeof (v as ApiError).error?.message === "string";

async function fail(res: Response): Promise<never> {
  const body: unknown = await res.json().catch(() => null);
  throw new ApiClientError(
    res.status,
    isApiError(body)
      ? body.error
      : { code: res.status >= 500 ? "internal" : "bad_request", message: "Something went wrong." },
  );
}

/** Success body (typed from the route), or throws `ApiClientError`. */
export async function unwrap<R extends { ok: boolean; json(): Promise<unknown> }>(
  response: R | Promise<R>,
): Promise<Awaited<ReturnType<R["json"]>>> {
  const res = await response;
  if (!res.ok) return fail(res as unknown as Response);
  return (await res.json()) as Awaited<ReturnType<R["json"]>>;
}

/** Same as `unwrap` for text bodies (CSV). */
export async function unwrapText<R extends { ok: boolean; text(): Promise<string> }>(
  response: R | Promise<R>,
): Promise<string> {
  const res = await response;
  if (!res.ok) return fail(res as unknown as Response);
  return res.text();
}
