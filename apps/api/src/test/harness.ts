// Builds an app over an in-memory D1 with a controllable clock, plus a tiny
// client that keeps cookies like a browser (or tokens like the Android app).
import { createApp } from "../app";
import {
  encryptTotpSecret,
  hashBackupCode,
  hashPin,
  newBackupCodes,
  newSecrets,
} from "../auth/credentials";
import { newTotpSecret, totpAt, TOTP_PERIOD_SECONDS } from "../auth/totp";
import type { Env } from "../types";
import { createTestD1 } from "./d1-sqlite";

export const START = Date.parse("2026-11-30T06:30:10.000Z");

export interface TestUser {
  id: string;
  email: string;
  pin: string;
  secret: string;
  backupCodes: string[];
}

export function setup() {
  const d1 = createTestD1();
  const secrets = newSecrets();
  const env: Env = { DB: d1.binding, ...secrets };
  const clock = { now: START };
  const app = createApp({ now: () => clock.now });

  const advance = (ms: number) => {
    clock.now += ms;
  };
  /** Moves to the next TOTP step, so a fresh code isn't a replay of the last one. */
  const nextStep = () => advance(TOTP_PERIOD_SECONDS * 1000);

  async function createUser(email: string, opts: { isDev?: boolean; pin?: string } = {}) {
    const id = `usr_${email.split("@")[0]}`;
    const pin = opts.pin ?? "246810";
    const secret = newTotpSecret();
    const backupCodes = newBackupCodes();
    d1.sqlite
      .prepare(
        "INSERT INTO users (id, email, is_dev, pin_hash, totp_secret_enc) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        id,
        email,
        opts.isDev ? 1 : 0,
        await hashPin(secrets.PIN_PEPPER, id, pin),
        await encryptTotpSecret(secrets.TOTP_ENC_KEY, id, secret),
      );
    d1.sqlite.prepare("INSERT INTO settings (user_id) VALUES (?)").run(id);
    for (const [i, code] of backupCodes.entries()) {
      d1.sqlite
        .prepare("INSERT INTO backup_codes (id, user_id, code_hash) VALUES (?, ?, ?)")
        .run(`bkc_${id}_${i}`, id, await hashBackupCode(secrets.TOKEN_HMAC_KEY, id, code));
    }
    const user: TestUser = { id, email, pin, secret, backupCodes };
    return user;
  }

  const code = (u: TestUser) => totpAt(u.secret, clock.now);

  /** A browser (cookie jar) or Android app (bearer + device header). */
  function client(kind: "web" | "android" = "web", ip = "203.0.113.7") {
    const jar = new Map<string, string>();
    const tokens: { device?: string; session?: string } = {};

    async function request(
      method: string,
      path: string,
      body?: unknown,
      extra: Record<string, string> = {},
    ) {
      const headers: Record<string, string> = { "CF-Connecting-IP": ip, ...extra };
      if (method !== "GET") headers["X-Kharcha"] = "1";
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (kind === "web" && jar.size) {
        headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      }
      if (kind === "android") {
        if (tokens.session) headers.Authorization = `Bearer ${tokens.session}`;
        if (tokens.device) headers["X-Kharcha-Device"] = tokens.device;
      }
      const res = await app.request(
        `/api${path}`,
        { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
        env,
      );
      for (const sc of res.headers.getSetCookie()) {
        const [pair] = sc.split(";");
        const [name, ...rest] = pair!.split("=");
        const value = rest.join("=");
        if (/Max-Age=0/i.test(sc) || value === "") jar.delete(name!);
        else jar.set(name!, value);
      }
      const isJson = res.headers.get("Content-Type")?.includes("application/json");
      const text = isJson ? "" : await res.text();
      const json = (isJson ? await res.json() : {}) as Record<string, unknown> & {
        error?: {
          code: string;
          reason?: string;
          remaining?: number;
          retryAt?: string;
          fields?: Record<string, string>;
        };
        tokens?: { device: string; session: string };
      };
      if (json.tokens) Object.assign(tokens, json.tokens);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests poke at any response shape
      return { status: res.status, json: json as any, text, headers: res.headers };
    }

    /** Full new-device sign-in: email → code → PIN. */
    async function signIn(u: TestUser) {
      await request("POST", "/auth/start", { email: u.email });
      const t = await request("POST", "/auth/totp", { email: u.email, code: await code(u) });
      const p = await request("POST", "/auth/pin", {
        email: u.email,
        challenge: t.json.challenge,
        pin: u.pin,
        platform: kind,
      });
      if (p.status !== 200) throw new Error(`sign-in failed: ${JSON.stringify(p.json)}`);
      nextStep();
      return p;
    }

    return {
      jar,
      tokens,
      signIn,
      get: (path: string, extra?: Record<string, string>) => request("GET", path, undefined, extra),
      post: (path: string, body?: unknown, extra?: Record<string, string>) =>
        request("POST", path, body ?? {}, extra),
      patch: (path: string, body: unknown) => request("PATCH", path, body),
      put: (path: string, body: unknown) => request("PUT", path, body),
      del: (path: string) => request("DELETE", path),
      raw: request,
    };
  }

  const row = <T>(sql: string, ...params: (string | number | null)[]) =>
    d1.sqlite.prepare(sql).get(...params) as T;
  const exec = (sql: string, ...params: (string | number | null)[]) =>
    d1.sqlite.prepare(sql).run(...params);

  return { app, env, secrets, clock, advance, nextStep, createUser, code, client, row, exec };
}
