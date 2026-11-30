// Structured errors: every non-2xx response is an `ApiError` body
// (packages/shared/src/schemas/common.ts).
import type { ApiError, AuthErrorReason, ErrorCode } from "@kharcha/shared";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./types";

type Extra = Omit<ApiError["error"], "code" | "message" | "requestId">;

export class HttpError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ErrorCode;
  readonly extra: Extra;

  constructor(status: ContentfulStatusCode, code: ErrorCode, message: string, extra: Extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** 401 with a reason the sign-in screen can act on. */
export const authError = (
  reason: AuthErrorReason,
  message: string,
  extra: Omit<Extra, "reason"> = {},
) => new HttpError(401, "unauthorized", message, { ...extra, reason });

export const cooldown = (message: string, retryAt: string) =>
  new HttpError(429, "rate_limited", message, { reason: "cooldown", retryAt });

export const notFound = (message = "Not found.") => new HttpError(404, "not_found", message);

export function errorResponse(c: Context<AppEnv>, err: HttpError) {
  const body: ApiError = {
    error: { code: err.code, message: err.message, ...err.extra, requestId: c.get("requestId") },
  };
  if (err.status === 429 && err.extra.retryAt) {
    const secs = Math.ceil((Date.parse(err.extra.retryAt) - c.get("now")) / 1000);
    c.header("Retry-After", String(Math.max(1, secs)));
  }
  return c.json(body, err.status);
}

export function onError(err: Error, c: Context<AppEnv>) {
  if (err instanceof HttpError) return errorResponse(c, err);
  if (err instanceof HTTPException && err.status < 500) {
    return errorResponse(
      c,
      new HttpError(
        err.status as ContentfulStatusCode,
        "bad_request",
        "That request didn’t look right.",
      ),
    );
  }
  console.error(`[${c.get("requestId")}]`, err);
  return errorResponse(c, new HttpError(500, "internal", "Something went wrong on our side."));
}

/** 400 with per-field messages, like a failed schema check. */
export const invalid = (
  fields: Record<string, string>,
  message = "Check the highlighted fields.",
) => new HttpError(400, "validation", message, { fields });

export const conflict = (message: string, fields?: Record<string, string>) =>
  new HttpError(409, "conflict", message, fields ? { fields } : {});
