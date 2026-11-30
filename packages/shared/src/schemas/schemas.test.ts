import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  apiErrorSchema,
  authPinSchema,
  authStartSchema,
  authTotpSchema,
  authBackupCodeSchema,
  backupCodeSchema,
  budgetSetSchema,
  categoryCreateSchema,
  categoryOrderSchema,
  categoryPatchSchema,
  changePinSchema,
  cycleQuerySchema,
  emailSchema,
  fieldErrors,
  localDateSchema,
  meSchema,
  paiseSchema,
  pinSchema,
  settingsPatchSchema,
  settingsSchema,
  totpCodeSchema,
  transactionFiltersSchema,
  transactionInputSchema,
  transactionPatchSchema,
  transactionSchema,
  type Equals,
} from "./index";

/** The first issue message, or null when valid. */
const err = (schema: z.ZodType, value: unknown) => {
  const r = schema.safeParse(value);
  return r.success ? null : (r.error.issues[0]?.message ?? "invalid");
};

describe("primitives", () => {
  it("localDate: real YYYY-MM-DD dates only", () => {
    expect(localDateSchema.parse("2028-02-29")).toBe("2028-02-29");
    expect(err(localDateSchema, "2026-02-29")).toMatch(/real date/);
    expect(err(localDateSchema, "2026-11-30T00:00:00Z")).not.toBeNull();
  });

  it("paise: positive safe integers within the limit", () => {
    expect(paiseSchema.parse(1)).toBe(1);
    expect(err(paiseSchema, 0)).toMatch(/more than zero/);
    expect(err(paiseSchema, -100)).toMatch(/more than zero/);
    expect(err(paiseSchema, 10.5)).not.toBeNull();
    expect(err(paiseSchema, 10_000_000_001)).toMatch(/too large/);
    expect(err(paiseSchema, "100")).not.toBeNull();
  });

  it("email: trimmed and lowercased", () => {
    expect(emailSchema.parse("  Me@Example.COM ")).toBe("me@example.com");
    expect(err(emailSchema, "not-an-email")).toMatch(/valid email/);
  });

  it("pin: exactly 6 digits", () => {
    expect(pinSchema.parse("012345")).toBe("012345");
    for (const bad of ["12345", "1234567", "12345a", " 123456"])
      expect(err(pinSchema, bad)).not.toBeNull();
  });

  it("totp code: forgives spaces and dashes", () => {
    expect(totpCodeSchema.parse("123 456")).toBe("123456");
    expect(totpCodeSchema.parse("123-456")).toBe("123456");
    expect(err(totpCodeSchema, "12345")).toMatch(/6-digit/);
  });

  it("backup code: any case, dash optional", () => {
    expect(backupCodeSchema.parse("khar-cha1")).toBe("KHARCHA1");
    expect(backupCodeSchema.parse("KHARCHA1")).toBe("KHARCHA1");
    expect(err(backupCodeSchema, "KHAR-CHA")).not.toBeNull();
  });
});

describe("auth", () => {
  it("start / totp / backup-code / pin", () => {
    expect(authStartSchema.parse({ email: "A@B.co" })).toEqual({ email: "a@b.co" });
    expect(authTotpSchema.parse({ email: "a@b.co", code: "123456" }).purpose).toBe("signin");
    expect(
      err(authTotpSchema, { email: "a@b.co", code: "123456", purpose: "other" }),
    ).not.toBeNull();
    expect(authBackupCodeSchema.parse({ email: "a@b.co", code: "abcd-1234" }).code).toBe(
      "ABCD1234",
    );
    expect(authPinSchema.parse({ email: "a@b.co", pin: "111111" }).platform).toBe("web");
  });

  it("change PIN must actually change it", () => {
    expect(err(changePinSchema, { currentPin: "111111", newPin: "111111" })).toMatch(/different/);
    expect(changePinSchema.safeParse({ currentPin: "111111", newPin: "222222" }).success).toBe(
      true,
    );
  });

  it("me", () => {
    const me = {
      id: "u1",
      email: "dev@kharcha.local",
      isDev: true,
      settings: {
        cycleStartDay: 7,
        timezone: "Asia/Kolkata",
        autoLockSeconds: 60,
        hideAmountsDefault: false,
      },
    };
    expect(meSchema.parse(me)).toEqual(me);
  });
});

describe("transactions", () => {
  const input = {
    type: "expense",
    amountPaise: 45000,
    categoryId: "food",
    paymentMethod: "upi",
    note: "  dinner  ",
    occurredOn: "2026-11-29",
  };

  it("input: trims the note and defaults it to empty", () => {
    expect(transactionInputSchema.parse(input).note).toBe("dinner");
    const { note: _note, ...noNote } = input;
    expect(transactionInputSchema.parse(noNote).note).toBe("");
  });

  it("input: amount > 0 and a category are required", () => {
    expect(err(transactionInputSchema, { ...input, amountPaise: 0 })).toMatch(/more than zero/);
    expect(err(transactionInputSchema, { ...input, categoryId: null })).toBe("Pick a category.");
    expect(err(transactionInputSchema, { ...input, type: "transfer" })).not.toBeNull();
    expect(err(transactionInputSchema, { ...input, paymentMethod: "cheque" })).not.toBeNull();
    expect(err(transactionInputSchema, { ...input, note: "x".repeat(201) })).toMatch(/200/);
  });

  it("patch: any subset, but not nothing", () => {
    expect(transactionPatchSchema.parse({ note: "lunch" })).toEqual({ note: "lunch" });
    expect(err(transactionPatchSchema, {})).toBe("Nothing to change.");
    expect(err(transactionPatchSchema, { amountPaise: -1 })).not.toBeNull();
  });

  it("entity round-trips", () => {
    const t = {
      ...input,
      id: "t1",
      note: "dinner",
      createdAt: "2026-11-29T10:00:00.000Z",
      updatedAt: "2026-11-29T10:00:00.000Z",
      deletedAt: null,
    };
    expect(transactionSchema.parse(t)).toEqual(t);
  });

  describe("filters (query strings)", () => {
    it("defaults", () => {
      expect(transactionFiltersSchema.parse({})).toEqual({ cycle: "all", limit: 40 });
    });

    it("coerces numbers from the query string", () => {
      const f = transactionFiltersSchema.parse({
        cycle: "2026-11-07",
        minPaise: "100000",
        limit: "20",
      });
      expect(f).toMatchObject({ cycle: "2026-11-07", minPaise: 100000, limit: 20 });
    });

    it("custom range: from ≤ to, and only with cycle=custom", () => {
      expect(
        transactionFiltersSchema.safeParse({
          cycle: "custom",
          from: "2026-11-01",
          to: "2026-11-30",
        }).success,
      ).toBe(true);
      expect(
        err(transactionFiltersSchema, { cycle: "custom", from: "2026-11-30", to: "2026-11-01" }),
      ).toMatch(/on or before/);
      expect(err(transactionFiltersSchema, { cycle: "all", from: "2026-11-01" })).toMatch(/custom/);
    });

    it("rejects bad values", () => {
      expect(err(transactionFiltersSchema, { cycle: "2026-13-01" })).not.toBeNull();
      expect(err(transactionFiltersSchema, { limit: "500" })).not.toBeNull();
      expect(err(transactionFiltersSchema, { minPaise: "abc" })).not.toBeNull();
      expect(err(transactionFiltersSchema, { q: "x".repeat(101) })).not.toBeNull();
    });
  });
});

describe("categories", () => {
  it("create: tidies the name, keeps one emoji, defaults to flexible", () => {
    expect(
      categoryCreateSchema.parse({ name: "  Pet   care ", kind: "expense", emoji: "🐾 dog" }),
    ).toEqual({
      name: "Pet care",
      kind: "expense",
      nature: "flexible",
      emoji: "🐾",
    });
  });

  it("create: fixed only sticks for expense categories", () => {
    expect(
      categoryCreateSchema.parse({ name: "Rent", kind: "expense", nature: "fixed", emoji: "🏠" })
        .nature,
    ).toBe("fixed");
    expect(
      categoryCreateSchema.parse({ name: "Salary", kind: "income", nature: "fixed", emoji: "💼" })
        .nature,
    ).toBe("flexible");
  });

  it("create: name and emoji are required", () => {
    expect(err(categoryCreateSchema, { name: "   ", kind: "expense", emoji: "🐾" })).toMatch(
      /name/,
    );
    expect(
      err(categoryCreateSchema, { name: "x".repeat(41), kind: "expense", emoji: "🐾" }),
    ).toMatch(/40/);
    expect(err(categoryCreateSchema, { name: "Pets", kind: "expense", emoji: "dog" })).toBe(
      "Pick an emoji.",
    );
  });

  it("patch and order", () => {
    expect(categoryPatchSchema.parse({ archived: true })).toEqual({ archived: true });
    expect(err(categoryPatchSchema, {})).toBe("Nothing to change.");
    expect(err(categoryPatchSchema, { kind: "income" })).toBe("Nothing to change.");
    expect(err(categoryOrderSchema, { ids: ["a", "a"] })).toMatch(/once/);
    expect(err(categoryOrderSchema, { ids: [] })).not.toBeNull();
  });
});

describe("budgets", () => {
  it("set: null category = overall cap, null amount = remove", () => {
    expect(budgetSetSchema.parse({ categoryId: null, amountPaise: 50_000_00 })).toEqual({
      categoryId: null,
      amountPaise: 50_000_00,
    });
    expect(budgetSetSchema.safeParse({ categoryId: "food", amountPaise: null }).success).toBe(true);
    expect(err(budgetSetSchema, { categoryId: "food", amountPaise: 0 })).toMatch(/more than zero/);
  });

  it("cycle query", () => {
    expect(cycleQuerySchema.parse({ cycle: "2026-11-07" })).toEqual({ cycle: "2026-11-07" });
    expect(err(cycleQuerySchema, {})).not.toBeNull();
  });
});

describe("settings", () => {
  it("entity", () => {
    expect(
      settingsSchema.safeParse({
        cycleStartDay: 31,
        timezone: "Asia/Kolkata",
        autoLockSeconds: 0,
        hideAmountsDefault: true,
      }).success,
    ).toBe(true);
    expect(err(settingsSchema.shape.timezone, "Mars/Olympus")).toMatch(/timezone/);
  });

  it("patch", () => {
    expect(settingsPatchSchema.parse({ cycleStartDay: 1 })).toEqual({ cycleStartDay: 1 });
    expect(err(settingsPatchSchema, { cycleStartDay: 32 })).toMatch(/1 and 31/);
    expect(err(settingsPatchSchema, { cycleStartDay: 0 })).toMatch(/1 and 31/);
    expect(err(settingsPatchSchema, { autoLockSeconds: 45 })).toMatch(/auto-lock/);
    expect(err(settingsPatchSchema, {})).toBe("Nothing to change.");
  });
});

describe("errors", () => {
  it("fieldErrors keeps the first message per field", () => {
    const r = transactionInputSchema.safeParse({
      type: "expense",
      amountPaise: 0,
      categoryId: null,
    });
    expect(r.success).toBe(false);
    const fields = fieldErrors(r.error!);
    expect(fields.amountPaise).toMatch(/more than zero/);
    expect(fields.categoryId).toBe("Pick a category.");
    expect(
      apiErrorSchema.safeParse({
        error: { code: "validation", message: "Check the form.", fields },
      }).success,
    ).toBe(true);
  });

  it("Equals helper really distinguishes types", () => {
    const same: Equals<{ a: 1 }, { a: 1 }> = true;
    // @ts-expect-error — different property types must not be "equal"
    const different: Equals<{ a: 1 }, { a: 2 }> = true;
    // @ts-expect-error — optional vs required must not be "equal"
    const optional: Equals<{ a?: 1 }, { a: 1 }> = true;
    expect([same, different, optional]).toEqual([true, true, true]);
  });
});
