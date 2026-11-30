import { fieldErrors } from "@kharcha/shared";
import type { MiddlewareHandler } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import { invalid } from "./errors";

async function parse<S extends z.ZodType>(schema: S, value: unknown): Promise<z.output<S>> {
  const r = await schema.safeParseAsync(value);
  if (!r.success) throw invalid(fieldErrors(r.error));
  return r.data;
}

// Hono would type the RPC client's input as the validator's *output* (after
// defaults and transforms), which is stricter than what callers may send.
// These say what each side really is: the schema's input going in, its
// output coming out.

/** Query strings: same keys (and optionality) as the schema's input, string values. */
type QueryInput<T> = { [K in keyof T]: string };

/** Validates the JSON body with a shared Zod schema. */
export const jsonBody = <S extends z.ZodType>(schema: S) =>
  validator("json", (value) => parse(schema, value)) as unknown as MiddlewareHandler<
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches Hono's own validator typing
    any,
    string,
    { in: { json: z.input<S> }; out: { json: z.output<S> } }
  >;

/** Validates the query string with a shared Zod schema (values arrive as strings). */
export const queryParams = <S extends z.ZodType>(schema: S) =>
  validator("query", (value) => parse(schema, value)) as unknown as MiddlewareHandler<
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches Hono's own validator typing
    any,
    string,
    { in: { query: QueryInput<z.input<S>> }; out: { query: z.output<S> } }
  >;
