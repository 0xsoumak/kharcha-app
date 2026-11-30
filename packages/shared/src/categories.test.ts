import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, SUGGESTED_EMOJIS, firstEmoji } from "./categories";
import { CATEGORY_KINDS } from "./constants";
import { categoryCreateSchema } from "./schemas/categories";

describe("DEFAULT_CATEGORIES", () => {
  it("keys are unique", () => {
    const keys = DEFAULT_CATEGORIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("names are unique within a kind", () => {
    for (const kind of CATEGORY_KINDS) {
      const names = DEFAULT_CATEGORIES.filter((c) => c.kind === kind).map((c) =>
        c.name.toLowerCase(),
      );
      expect(names.length, kind).toBeGreaterThan(0);
      expect(new Set(names).size, kind).toBe(names.length);
    }
  });

  it("every entry would pass the create-category schema unchanged", () => {
    for (const c of DEFAULT_CATEGORIES) {
      const parsed = categoryCreateSchema.parse(c);
      expect(parsed, c.key).toMatchObject({ name: c.name, kind: c.kind, emoji: c.emoji });
    }
  });

  it("investment categories are all flexible (fixed/flexible only affects spending)", () => {
    const fixedInvestments = DEFAULT_CATEGORIES.filter(
      (c) => c.kind === "investment" && c.nature === "fixed",
    );
    expect(fixedInvestments).toEqual([]);
  });
});

describe("firstEmoji", () => {
  it("keeps only the first emoji, including multi-codepoint ones", () => {
    expect(firstEmoji("🍽️ dinner")).toBe("🍽️");
    expect(firstEmoji("  🏋️‍♀️🍕")).toBe("🏋️‍♀️");
    expect(firstEmoji("🇮🇳")).toBe("🇮🇳");
  });

  it("null for text or blank", () => {
    expect(firstEmoji("food")).toBeNull();
    expect(firstEmoji("   ")).toBeNull();
    expect(firstEmoji("a🍕")).toBeNull();
  });

  it("every suggested emoji is recognised", () => {
    for (const e of SUGGESTED_EMOJIS) expect(firstEmoji(e), e).toBe(e);
  });
});
