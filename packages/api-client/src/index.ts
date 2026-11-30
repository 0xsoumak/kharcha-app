// Typed Hono RPC client (`createClient`), one function per endpoint
// (`createApi`), and — from "@kharcha/api-client/react" — TanStack Query hooks.
export { ApiClientError, createClient, unwrap, unwrapText } from "./client";
export type { Client, ClientOptions } from "./client";
export { createApi } from "./api";
export type { Api, TransactionQuery } from "./api";
