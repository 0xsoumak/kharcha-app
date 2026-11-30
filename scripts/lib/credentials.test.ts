// The CLI's SQL, applied to the real migrations, must produce users the
// Worker accepts — same hashes, same encryption — and a reset must lock out
// every old credential and device.
import { createApp } from "@kharcha/api/app";
import {
  newSecrets,
  newBackupCodes,
  newTotpSecret,
  totpAt,
  totpStep,
} from "@kharcha/api/auth-core";
import { createTestD1 } from "@kharcha/api/testing";
import { DEFAULT_CATEGORIES } from "@kharcha/shared";
import { describe, expect, it } from "vitest";
import { buildCreateUserSql, buildResetAuthSql, type Credentials } from "./credentials.ts";

const STEP_MS = 30_000;

function world() {
  const d1 = createTestD1();
  const secrets = newSecrets();
  const clock = { now: Date.parse("2026-11-30T06:30:10.000Z") };
  const app = createApp({ now: () => clock.now });
  const env = { DB: d1.binding, ...secrets };
  const post = async (path: string, body: object, cookie = "") => {
    const res = await app.request(
      `/api${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Kharcha": "1", Cookie: cookie },
        body: JSON.stringify(body),
      },
      env,
    );
    return { status: res.status, json: (await res.json()) as Record<string, unknown>, res };
  };
  const creds = (pin: string): Credentials => ({
    pin,
    totpSecret: newTotpSecret(),
    totpStep: totpStep(clock.now),
    backupCodes: newBackupCodes(),
  });
  return { d1, secrets, clock, post, creds };
}

async function signIn(w: ReturnType<typeof world>, email: string, c: Credentials) {
  w.clock.now += STEP_MS; // the code used to confirm setup can't be replayed
  const t = await w.post("/auth/totp", { email, code: await totpAt(c.totpSecret, w.clock.now) });
  if (t.status !== 200) return t;
  return w.post("/auth/pin", { email, challenge: t.json.challenge, pin: c.pin });
}

describe("kharcha:create-user SQL", () => {
  it("creates a prod user the Worker signs in, with default categories", async () => {
    const w = world();
    const c = w.creds("424242");
    w.d1.sqlite.exec(
      await buildCreateUserSql({
        secrets: w.secrets,
        userId: "usr_me",
        email: "me@example.com",
        isDev: false,
        exists: false,
        credentials: c,
      }),
    );
    expect((await signIn(w, "me@example.com", c)).status).toBe(200);
    const n = (t: string) =>
      (
        w.d1.sqlite.prepare(`SELECT count(*) AS n FROM ${t} WHERE user_id = 'usr_me'`).get() as {
          n: number;
        }
      ).n;
    expect(n("categories")).toBe(DEFAULT_CATEGORIES.length);
    expect(n("settings")).toBe(1);
    expect(n("backup_codes")).toBe(8);
    expect(n("transactions")).toBe(0);
  });

  it("the confirming code can't be replayed to sign in", async () => {
    const w = world();
    const c = w.creds("424242");
    w.d1.sqlite.exec(
      await buildCreateUserSql({
        secrets: w.secrets,
        userId: "usr_me",
        email: "me@example.com",
        isDev: false,
        exists: false,
        credentials: c,
      }),
    );
    const r = await w.post("/auth/totp", {
      email: "me@example.com",
      code: await totpAt(c.totpSecret, w.clock.now),
    });
    expect(r.status).toBe(401);
  });

  it("gives a seeded dev user (no PIN yet) credentials, without touching its data", async () => {
    const w = world();
    w.d1.sqlite.exec(`
      INSERT INTO users (id, email, is_dev) VALUES ('usr_dev', 'dev@kharcha.local', 1);
      INSERT INTO settings (user_id, cycle_start_day) VALUES ('usr_dev', 1);
      INSERT INTO categories (id, user_id, name, kind, emoji) VALUES ('cat_dev_x', 'usr_dev', 'X', 'expense', '📦');`);
    const c = w.creds("111111");
    w.d1.sqlite.exec(
      await buildCreateUserSql({
        secrets: w.secrets,
        userId: "usr_dev",
        email: "dev@kharcha.local",
        isDev: true,
        exists: true,
        credentials: c,
      }),
    );
    const pin = await signIn(w, "dev@kharcha.local", c);
    expect(pin.status).toBe(200);
    const settings = w.d1.sqlite
      .prepare("SELECT cycle_start_day FROM settings WHERE user_id = 'usr_dev'")
      .get();
    expect(settings).toEqual({ cycle_start_day: 1 });
    expect(w.d1.sqlite.prepare("SELECT count(*) AS n FROM categories").get()).toEqual({ n: 1 });
  });
});

describe("kharcha:reset-auth SQL", () => {
  it("replaces every credential and untrusts every device", async () => {
    const w = world();
    const old = w.creds("424242");
    w.d1.sqlite.exec(
      await buildCreateUserSql({
        secrets: w.secrets,
        userId: "usr_me",
        email: "me@example.com",
        isDev: false,
        exists: false,
        credentials: old,
      }),
    );
    const first = await signIn(w, "me@example.com", old);
    const cookie = first.res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    // Lock the code counter too — a reset clears it.
    for (let i = 0; i < 5; i++)
      await w.post("/auth/totp", { email: "me@example.com", code: "000000" });

    const fresh = w.creds("987654");
    w.d1.sqlite.exec(
      await buildResetAuthSql({
        secrets: w.secrets,
        userId: "usr_me",
        email: "me@example.com",
        credentials: fresh,
        now: new Date(w.clock.now).toISOString(),
      }),
    );

    // Old trusted device: no longer PIN-only, and its session is gone.
    expect((await w.post("/auth/start", { email: "me@example.com" }, cookie)).json).toEqual({
      next: "totp",
    });
    expect((await w.post("/auth/logout", {}, cookie)).status).toBe(200);
    // Old authenticator and backup codes are dead; the new ones work.
    w.clock.now += STEP_MS;
    const oldCode = await w.post("/auth/totp", {
      email: "me@example.com",
      code: await totpAt(old.totpSecret, w.clock.now),
    });
    expect(oldCode.status).toBe(401);
    const oldBackup = await w.post("/auth/backup-code", {
      email: "me@example.com",
      code: old.backupCodes[0],
    });
    expect(oldBackup.status).toBe(401);
    expect((await signIn(w, "me@example.com", fresh)).status).toBe(200);
  });
});
