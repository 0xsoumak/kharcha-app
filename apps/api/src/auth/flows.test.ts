// End-to-end auth flows through the real Hono app, against the real
// migrations in SQLite (see test/d1-sqlite.ts), with a fake clock.
import { beforeEach, describe, expect, it } from "vitest";
import { setup, type TestUser } from "../test/harness";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

let t: ReturnType<typeof setup>;
let prod: TestUser;
let dev: TestUser;

beforeEach(async () => {
  t = setup();
  prod = await t.createUser("me@example.com");
  dev = await t.createUser("dev@kharcha.local", { isDev: true, pin: "111111" });
});

describe("new device", () => {
  it("email → authenticator code → PIN → signed in and trusted", async () => {
    const web = t.client();
    expect((await web.post("/auth/start", { email: prod.email })).json).toEqual({ next: "totp" });

    const totp = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    expect(totp.status).toBe(200);
    expect(totp.json.challenge).toEqual(expect.any(String));

    const pin = await web.post("/auth/pin", {
      email: prod.email,
      challenge: totp.json.challenge,
      pin: prod.pin,
    });
    expect(pin.status).toBe(200);
    expect(pin.json).toEqual({ relinkRequired: false });

    const cookies = pin.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    for (const c of cookies) {
      expect(c).toMatch(/HttpOnly/);
      expect(c).toMatch(/Secure/);
      expect(c).toMatch(/SameSite=Strict/);
      expect(c).toMatch(/Path=\/api/);
    }

    const me = await web.get("/auth/me");
    expect(me.status).toBe(200);
    expect(me.json).toMatchObject({ id: prod.id, email: prod.email, isDev: false });
    expect(me.json.settings).toMatchObject({ cycleStartDay: 7, timezone: "Asia/Kolkata" });
  });

  it("stores only hashes: no raw token, PIN or secret in the database", async () => {
    const web = t.client();
    await web.signIn(prod);
    const dump = JSON.stringify([
      t.row("SELECT * FROM users WHERE id = ?", prod.id),
      t.row("SELECT * FROM devices"),
      t.row("SELECT * FROM sessions"),
    ]);
    for (const v of web.jar.values()) expect(dump).not.toContain(v);
    expect(dump).not.toContain(prod.pin);
    expect(dump).not.toContain(prod.secret);
  });

  it("names the device from the User-Agent", async () => {
    const web = t.client();
    await web.post("/auth/start", { email: prod.email });
    const ch = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    await web.post(
      "/auth/pin",
      { email: prod.email, challenge: ch.json.challenge, pin: prod.pin },
      {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
      },
    );
    expect(t.row<{ name: string }>("SELECT name FROM devices").name).toBe("Firefox on Windows");
  });
});

describe("trusted device", () => {
  it("asks only for the PIN after sign-out", async () => {
    const web = t.client();
    await web.signIn(prod);
    expect((await web.post("/auth/logout")).json).toEqual({ ok: true });
    expect((await web.get("/auth/me")).status).toBe(401);

    expect((await web.post("/auth/start", { email: prod.email })).json).toEqual({ next: "pin" });
    const pin = await web.post("/auth/pin", { email: prod.email, pin: prod.pin });
    expect(pin.status).toBe(200);
    expect((await web.get("/auth/me")).status).toBe(200);
    // Still one device, its trust refreshed — not a second one.
    expect(t.row<{ n: number }>("SELECT count(*) AS n FROM devices").n).toBe(1);
  });

  it("keeps the dev and prod users trusted side by side in one browser", async () => {
    const web = t.client();
    await web.signIn(prod);
    await web.post("/auth/logout");
    await web.signIn(dev);
    await web.post("/auth/logout");
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("pin");
    expect((await web.post("/auth/start", { email: dev.email })).json.next).toBe("pin");
  });

  it("PIN-only is refused without a trusted device", async () => {
    const web = t.client();
    const r = await web.post("/auth/pin", { email: prod.email, pin: prod.pin });
    expect(r.status).toBe(401);
    expect(r.json.error).toMatchObject({ code: "unauthorized", reason: "untrusted" });
  });

  it("trust lasts 180 days and is refreshed on use", async () => {
    const web = t.client();
    await web.signIn(prod);
    await web.post("/auth/logout");

    t.advance(170 * DAY);
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("pin");
    await web.post("/auth/pin", { email: prod.email, pin: prod.pin }); // refreshes trust
    await web.post("/auth/logout");

    t.advance(170 * DAY); // 340 days since first sign-in, 170 since last use
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("pin");

    t.advance(11 * DAY);
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("totp");
    const r = await web.post("/auth/pin", { email: prod.email, pin: prod.pin });
    expect(r.json.error?.reason).toBe("untrusted");
  });
});

describe("no email enumeration", () => {
  it("answers an unknown email exactly like a known one", async () => {
    const web = t.client();
    const ghost = "nobody@example.com";
    expect((await web.post("/auth/start", { email: ghost })).json).toEqual({ next: "totp" });

    const known = await web.post("/auth/totp", { email: prod.email, code: "000000" });
    const unknown = await web.post("/auth/totp", { email: ghost, code: "000000" });
    expect(unknown.status).toBe(known.status);
    expect({ ...unknown.json.error, requestId: 0 }).toEqual({ ...known.json.error, requestId: 0 });

    const bk = await web.post("/auth/backup-code", { email: ghost, code: "ABCD-EFGH" });
    expect(bk.json.error).toMatchObject({ reason: "invalid", remaining: 3 });

    const pin = await web.post("/auth/pin", { email: ghost, pin: "123456" });
    expect(pin.json.error?.reason).toBe("untrusted");
  });
});

describe("authenticator codes", () => {
  it("can't be replayed", async () => {
    const web = t.client();
    const code = await t.code(prod);
    expect((await web.post("/auth/totp", { email: prod.email, code })).status).toBe(200);
    const again = await web.post("/auth/totp", { email: prod.email, code });
    expect(again.status).toBe(401);
    expect(again.json.error?.reason).toBe("invalid");
    t.nextStep();
    expect(
      (await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) })).status,
    ).toBe(200);
  });

  it("accepts spaces and dashes in the code", async () => {
    const web = t.client();
    const c = await t.code(prod);
    const r = await web.post("/auth/totp", {
      email: prod.email,
      code: `${c.slice(0, 3)} ${c.slice(3)}`,
    });
    expect(r.status).toBe(200);
  });

  it("5 wrong codes in 15 minutes → 15-minute cooldown", async () => {
    const web = t.client();
    for (let i = 1; i <= 4; i++) {
      const r = await web.post("/auth/totp", { email: prod.email, code: "000000" });
      expect(r.json.error).toMatchObject({ reason: "invalid", remaining: 5 - i });
    }
    const fifth = await web.post("/auth/totp", { email: prod.email, code: "000000" });
    expect(fifth.status).toBe(429);
    expect(fifth.json.error).toMatchObject({ code: "rate_limited", reason: "cooldown" });
    expect(fifth.headers.get("Retry-After")).toBe("900");

    // Even the right code (or a backup code) is refused during the cooldown.
    const right = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    expect(right.status).toBe(429);
    const bk = await web.post("/auth/backup-code", {
      email: prod.email,
      code: prod.backupCodes[0],
    });
    expect(bk.status).toBe(429);

    t.advance(15 * MIN);
    expect(
      (await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) })).status,
    ).toBe(200);
  });

  it("wrong codes spread over more than 15 minutes don't lock", async () => {
    const web = t.client();
    for (let i = 0; i < 4; i++) await web.post("/auth/totp", { email: prod.email, code: "000000" });
    t.advance(16 * MIN);
    const r = await web.post("/auth/totp", { email: prod.email, code: "000000" });
    expect(r.json.error).toMatchObject({ reason: "invalid", remaining: 4 });
  });

  it("a cooldown on one user doesn't affect another", async () => {
    const web = t.client();
    for (let i = 0; i < 5; i++) await web.post("/auth/totp", { email: prod.email, code: "000000" });
    expect(
      (await web.post("/auth/totp", { email: dev.email, code: await t.code(dev) })).status,
    ).toBe(200);
  });
});

describe("challenges", () => {
  it("are single-use", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    const body = { email: prod.email, challenge: ch.json.challenge, pin: prod.pin };
    expect((await web.post("/auth/pin", body)).status).toBe(200);
    const again = await t.client().post("/auth/pin", body);
    expect(again.json.error?.reason).toBe("expired");
  });

  it("expire after 5 minutes", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    t.advance(5 * MIN + 1);
    const r = await web.post("/auth/pin", {
      email: prod.email,
      challenge: ch.json.challenge,
      pin: prod.pin,
    });
    expect(r.json.error?.reason).toBe("expired");
  });

  it("only work for the user they were issued to", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", { email: dev.email, code: await t.code(dev) });
    const r = await web.post("/auth/pin", {
      email: prod.email,
      challenge: ch.json.challenge,
      pin: prod.pin,
    });
    expect(r.json.error?.reason).toBe("expired");
  });
});

describe("PIN lockout", () => {
  it("5 wrong PINs on a trusted device → device untrusted, its session ended", async () => {
    const web = t.client();
    await web.signIn(prod);
    const other = t.client("web", "198.51.100.1");
    await other.signIn(prod);

    for (let i = 1; i <= 4; i++) {
      const r = await web.post("/auth/pin", { email: prod.email, pin: "000000" });
      expect(r.json.error).toMatchObject({ reason: "invalid", remaining: 5 - i });
    }
    const fifth = await web.post("/auth/pin", { email: prod.email, pin: "000000" });
    expect(fifth.json.error?.reason).toBe("untrusted");

    expect((await web.get("/auth/me")).status).toBe(401);
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("totp");
    // The right PIN alone no longer works here…
    expect(
      (await web.post("/auth/pin", { email: prod.email, pin: prod.pin })).json.error?.reason,
    ).toBe("untrusted");
    // …but other devices are untouched, and a fresh code re-trusts this one.
    expect((await other.get("/auth/me")).status).toBe(200);
    await web.signIn(prod);
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("pin");
    expect(t.row<{ n: number }>("SELECT count(*) AS n FROM devices").n).toBe(2);
  });

  it("5 wrong PINs after a code → the challenge dies too", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    const body = { email: prod.email, challenge: ch.json.challenge, pin: "000000" };
    for (let i = 0; i < 4; i++) await web.post("/auth/pin", body);
    expect((await web.post("/auth/pin", body)).json.error?.reason).toBe("untrusted");
    const right = await web.post("/auth/pin", { ...body, pin: prod.pin });
    expect(right.json.error?.reason).toBe("expired");
  });

  it("a right PIN resets the count", async () => {
    const web = t.client();
    await web.signIn(prod);
    await web.post("/auth/logout");
    for (let i = 0; i < 4; i++) await web.post("/auth/pin", { email: prod.email, pin: "000000" });
    expect((await web.post("/auth/pin", { email: prod.email, pin: prod.pin })).status).toBe(200);
    const r = await web.post("/auth/pin", { email: prod.email, pin: "000000" });
    expect(r.json.error?.remaining).toBe(4);
  });
});

describe("forgot PIN", () => {
  it("authenticator code (reset) → new PIN → signed in; old PIN stops working", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", {
      email: prod.email,
      code: await t.code(prod),
      purpose: "reset",
    });
    // A reset challenge can't be spent at the normal PIN step…
    const misuse = await web.post("/auth/pin", {
      email: prod.email,
      challenge: ch.json.challenge,
      pin: prod.pin,
    });
    expect(misuse.json.error?.reason).toBe("expired");

    const r = await web.post("/auth/pin/reset", { challenge: ch.json.challenge, newPin: "135790" });
    expect(r.status).toBe(200);
    expect((await web.get("/auth/me")).status).toBe(200);

    await web.post("/auth/logout");
    expect(
      (await web.post("/auth/pin", { email: prod.email, pin: prod.pin })).json.error?.reason,
    ).toBe("invalid");
    expect((await web.post("/auth/pin", { email: prod.email, pin: "135790" })).status).toBe(200);

    // …and it's single-use.
    const again = await web.post("/auth/pin/reset", {
      challenge: ch.json.challenge,
      newPin: "999999",
    });
    expect(again.json.error?.reason).toBe("expired");
  });

  it("a sign-in challenge can't reset the PIN", async () => {
    const web = t.client();
    const ch = await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) });
    const r = await web.post("/auth/pin/reset", { challenge: ch.json.challenge, newPin: "135790" });
    expect(r.json.error?.reason).toBe("expired");
  });
});

describe("lost authenticator", () => {
  it("backup code → PIN → re-link required → new authenticator replaces the old one", async () => {
    const web = t.client();
    const bk = await web.post("/auth/backup-code", {
      email: prod.email,
      code: prod.backupCodes[2]!.toLowerCase().replace("-", ""),
    });
    expect(bk.status).toBe(200);
    const pin = await web.post("/auth/pin", {
      email: prod.email,
      challenge: bk.json.challenge,
      pin: prod.pin,
    });
    expect(pin.json).toEqual({ relinkRequired: true });

    // Used once, never again.
    const reuse = await web.post("/auth/backup-code", {
      email: prod.email,
      code: prod.backupCodes[2],
    });
    expect(reuse.json.error?.reason).toBe("invalid");
    expect((await web.get("/security/backup-codes")).json).toEqual({ remaining: 7 });

    const start = await web.post("/security/totp/relink");
    expect(start.json.uri).toMatch(/^otpauth:\/\/totp\//);
    const newUser = { ...prod, secret: start.json.secret as string };

    const wrong = await web.post("/security/totp/relink/confirm", {
      pending: start.json.pending,
      code: "000000",
    });
    expect(wrong.json.error?.reason).toBe("mismatch");
    // The old authenticator still works until the new one is confirmed.
    expect(
      (await t.client().post("/auth/totp", { email: prod.email, code: await t.code(prod) })).status,
    ).toBe(200);
    t.nextStep();

    const ok = await web.post("/security/totp/relink/confirm", {
      pending: start.json.pending,
      code: await t.code(newUser),
    });
    expect(ok.json).toEqual({ ok: true });
    t.nextStep();
    expect(
      (await t.client().post("/auth/totp", { email: prod.email, code: await t.code(prod) })).status,
    ).toBe(401);
    expect(
      (await t.client().post("/auth/totp", { email: prod.email, code: await t.code(newUser) }))
        .status,
    ).toBe(200);
  });

  it("a re-link can't be confirmed late or by another user", async () => {
    const a = t.client();
    await a.signIn(prod);
    const b = t.client("web", "198.51.100.2");
    await b.signIn(dev);
    const start = await a.post("/security/totp/relink");
    const code = await t.code({ ...prod, secret: start.json.secret as string });

    const stolen = await b.post("/security/totp/relink/confirm", {
      pending: start.json.pending,
      code,
    });
    expect(stolen.json.error?.reason).toBe("expired");

    t.advance(10 * MIN + 1);
    const late = await a.post("/security/totp/relink/confirm", {
      pending: start.json.pending,
      code,
    });
    expect(late.json.error?.reason).toBe("expired");
  });
});

describe("sessions", () => {
  it("web: 30 minutes idle ends the session; activity keeps it going", async () => {
    const web = t.client();
    await web.signIn(prod);
    for (let i = 0; i < 4; i++) {
      t.advance(25 * MIN);
      expect((await web.get("/auth/me")).status).toBe(200);
    }
    t.advance(31 * MIN);
    const r = await web.get("/auth/me");
    expect(r.status).toBe(401);
    expect(r.json.error?.reason).toBe("expired");
    // Device still trusted: PIN brings you back.
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("pin");
  });

  it("web: 12 hours absolute, however active", async () => {
    const web = t.client();
    await web.signIn(prod);
    for (let elapsed = 0; elapsed < 12 * HOUR - 20 * MIN; elapsed += 20 * MIN) {
      t.advance(20 * MIN);
      expect((await web.get("/auth/me")).status).toBe(200);
    }
    t.advance(25 * MIN);
    expect((await web.get("/auth/me")).status).toBe(401);
  });

  it("android: bearer tokens, 30-day session, PIN-only with the device header", async () => {
    const app = t.client("android");
    const r = await app.signIn(prod);
    expect(r.json.tokens).toEqual({ device: expect.any(String), session: expect.any(String) });
    expect(r.headers.getSetCookie()).toHaveLength(0);

    t.advance(29 * DAY);
    expect((await app.get("/auth/me")).status).toBe(200);
    t.advance(2 * DAY);
    expect((await app.get("/auth/me")).status).toBe(401);

    expect((await app.post("/auth/start", { email: prod.email })).json.next).toBe("pin");
    const again = await app.post("/auth/pin", {
      email: prod.email,
      pin: prod.pin,
      platform: "android",
    });
    expect(again.json.tokens?.device).toBe(r.json.tokens?.device);
    expect((await app.get("/auth/me")).status).toBe(200);
  });

  it("rejects made-up and missing tokens", async () => {
    const web = t.client();
    expect((await web.get("/auth/me")).json.error?.reason).toBe("expired");
    const fake = await web.get("/auth/me", { Authorization: "Bearer not-a-token" });
    expect(fake.status).toBe(401);
  });

  it("signing in again on a device replaces its session", async () => {
    const web = t.client();
    await web.signIn(prod);
    await web.post("/auth/pin", { email: prod.email, pin: prod.pin });
    expect(t.row<{ n: number }>("SELECT count(*) AS n FROM sessions").n).toBe(1);
  });
});

describe("devices", () => {
  it("lists the user's devices and revoking one ends its session at once", async () => {
    const laptop = t.client();
    await laptop.signIn(prod);
    const phone = t.client("android");
    await phone.signIn(prod);

    const list = await laptop.get("/devices");
    expect(list.json).toHaveLength(2);
    const items = list.json as unknown as { id: string; platform: string; current: boolean }[];
    const phoneDevice = items.find((d) => d.platform === "android")!;
    expect(items.find((d) => d.current)?.platform).toBe("web");

    expect((await laptop.del(`/devices/${phoneDevice.id}`)).json).toEqual({ signedOut: false });
    expect((await phone.get("/auth/me")).status).toBe(401);
    // The revoked token can never be trusted again.
    expect((await phone.post("/auth/start", { email: prod.email })).json.next).toBe("totp");
    expect((await laptop.get("/devices")).json).toHaveLength(1);
    expect((await laptop.del(`/devices/${phoneDevice.id}`)).status).toBe(404);
  });

  it("revoking the current device signs out and clears its cookies", async () => {
    const web = t.client();
    await web.signIn(prod);
    const [me] = (await web.get("/devices")).json as unknown as { id: string }[];
    const r = await web.del(`/devices/${me!.id}`);
    expect(r.json).toEqual({ signedOut: true });
    expect(web.jar.size).toBe(0);
    expect((await web.get("/auth/me")).status).toBe(401);
  });
});

describe("user scoping", () => {
  it("dev never sees or touches prod's devices", async () => {
    const prodWeb = t.client();
    await prodWeb.signIn(prod);
    const devWeb = t.client("web", "198.51.100.3");
    await devWeb.signIn(dev);

    const devList = (await devWeb.get("/devices")).json as unknown as { id: string }[];
    const prodList = (await prodWeb.get("/devices")).json as unknown as { id: string }[];
    expect(devList).toHaveLength(1);
    expect(devList[0]!.id).not.toBe(prodList[0]!.id);

    expect((await devWeb.del(`/devices/${prodList[0]!.id}`)).status).toBe(404);
    expect((await prodWeb.get("/auth/me")).status).toBe(200);
    expect((await devWeb.get("/auth/me")).json).toMatchObject({ email: dev.email, isDev: true });
  });

  it("a trusted device of one user doesn't help another", async () => {
    const web = t.client();
    await web.signIn(dev);
    await web.post("/auth/logout");
    expect((await web.post("/auth/start", { email: prod.email })).json.next).toBe("totp");
    expect(
      (await web.post("/auth/pin", { email: prod.email, pin: prod.pin })).json.error?.reason,
    ).toBe("untrusted");
  });
});

describe("security settings", () => {
  it("changes the PIN only with the current one", async () => {
    const web = t.client();
    await web.signIn(prod);
    const wrong = await web.post("/security/pin", { currentPin: "000000", newPin: "112233" });
    expect(wrong.json.error).toMatchObject({ reason: "invalid", remaining: 4 });
    const same = await web.post("/security/pin", { currentPin: prod.pin, newPin: prod.pin });
    expect(same.json.error?.code).toBe("validation");
    expect(
      (await web.post("/security/pin", { currentPin: prod.pin, newPin: "112233" })).json,
    ).toEqual({ ok: true });

    await web.post("/auth/logout");
    expect((await web.post("/auth/pin", { email: prod.email, pin: "112233" })).status).toBe(200);
  });

  it("5 wrong PINs in settings sign this device out", async () => {
    const web = t.client();
    await web.signIn(prod);
    for (let i = 0; i < 4; i++) await web.post("/security/backup-codes", { pin: "000000" });
    const r = await web.post("/security/backup-codes", { pin: "000000" });
    expect(r.json.error?.reason).toBe("untrusted");
    expect((await web.get("/auth/me")).status).toBe(401);
  });

  it("regenerates backup codes; the old set stops working", async () => {
    const web = t.client();
    await web.signIn(prod);
    const r = await web.post("/security/backup-codes", { pin: prod.pin });
    const codes = r.json.codes as string[];
    expect(codes).toHaveLength(8);
    expect((await web.get("/security/backup-codes")).json).toEqual({ remaining: 8 });

    const old = await t
      .client()
      .post("/auth/backup-code", { email: prod.email, code: prod.backupCodes[0] });
    expect(old.status).toBe(401);
    const fresh = await t.client().post("/auth/backup-code", { email: prod.email, code: codes[0] });
    expect(fresh.status).toBe(200);
  });

  it("all need a session", async () => {
    const anon = t.client();
    for (const path of ["/security/pin", "/security/backup-codes", "/security/totp/relink"]) {
      expect((await anon.post(path, {})).status).toBe(401);
    }
    expect((await anon.get("/devices")).status).toBe(401);
  });
});

describe("protection", () => {
  it("CSRF: mutating requests need X-Kharcha: 1", async () => {
    const web = t.client();
    await web.signIn(prod);
    const res = await t.app.request(
      "/api/auth/logout",
      { method: "POST", headers: { Cookie: [...web.jar].map(([k, v]) => `${k}=${v}`).join("; ") } },
      t.env,
    );
    expect(res.status).toBe(403);
    expect((await web.get("/auth/me")).status).toBe(200);
  });

  it("throttles sign-in requests per IP", async () => {
    const web = t.client("web", "192.0.2.50");
    for (let i = 0; i < 30; i++) {
      expect((await web.post("/auth/start", { email: prod.email })).status).toBe(200);
    }
    const blocked = await web.post("/auth/start", { email: prod.email });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error?.reason).toBe("cooldown");
    // Even a correct sign-in from that IP waits…
    expect(
      (await web.post("/auth/totp", { email: prod.email, code: await t.code(prod) })).status,
    ).toBe(429);
    // …other networks don't.
    expect(
      (await t.client("web", "192.0.2.51").post("/auth/start", { email: prod.email })).status,
    ).toBe(200);
    t.advance(15 * MIN);
    expect((await web.post("/auth/start", { email: prod.email })).status).toBe(200);
  });

  it("validation errors name the field", async () => {
    const r = await t.client().post("/auth/pin", { email: "not-an-email", pin: "12" });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatchObject({ code: "validation" });
    expect(Object.keys(r.json.error?.fields ?? {})).toEqual(["email", "pin"]);
  });

  it("unknown routes get the structured 404 and nothing is cacheable", async () => {
    const r = await t.client().get("/nope");
    expect(r.status).toBe(404);
    expect(r.json.error?.code).toBe("not_found");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
});
