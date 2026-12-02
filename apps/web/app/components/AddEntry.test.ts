import { describe, expect, it } from "vitest";
import { applyAmountKey, rankCategoryChips } from "./AddEntry";

describe("applyAmountKey", () => {
  it("appends digits, replacing a lone zero", () => {
    expect(applyAmountKey("", "4")).toBe("4");
    expect(applyAmountKey("45", "0")).toBe("450");
    expect(applyAmountKey("0", "7")).toBe("7");
  });

  it("allows one decimal point and two places", () => {
    expect(applyAmountKey("", ".")).toBe("0.");
    expect(applyAmountKey("99", ".")).toBe("99.");
    expect(applyAmountKey("99.5", ".")).toBeNull();
    expect(applyAmountKey("99.5", "0")).toBe("99.50");
    expect(applyAmountKey("99.50", "1")).toBeNull();
  });

  it("caps the length", () => {
    expect(applyAmountKey("123456789012", "3")).toBeNull();
  });

  it("Backspace removes the last character; other keys are ignored", () => {
    expect(applyAmountKey("450", "Backspace")).toBe("45");
    expect(applyAmountKey("", "Backspace")).toBeNull();
    expect(applyAmountKey("45", "a")).toBeNull();
    expect(applyAmountKey("45", "Enter")).toBeNull();
  });
});

describe("rankCategoryChips", () => {
  const cats = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}` }));
  const ids = (r: { shown: { id: string }[] }) => r.shown.map((c) => c.id);

  it("shows short lists in full", () => {
    const few = cats.slice(0, 10);
    expect(rankCategoryChips(few, new Map(), false, null)).toEqual({
      shown: few,
      collapsible: false,
      hidden: 0,
    });
  });

  it("puts the most-used first, ties in the user's order, the rest behind More", () => {
    const usage = new Map([
      ["c12", 9],
      ["c5", 4],
    ]);
    const r = rankCategoryChips(cats, usage, false, null);
    expect(ids(r)).toEqual(["c12", "c5", "c0", "c1", "c2", "c3", "c4", "c6"]);
    expect(r).toMatchObject({ collapsible: true, hidden: 6 });
  });

  it("keeps a picked category visible, and expands without moving the top chips", () => {
    const usage = new Map([["c12", 9]]);
    expect(ids(rankCategoryChips(cats, usage, false, "c13")).at(-1)).toBe("c13");
    const all = ids(rankCategoryChips(cats, usage, true, null));
    expect(all.slice(0, 8)).toEqual(["c12", "c0", "c1", "c2", "c3", "c4", "c5", "c6"]);
    expect(all).toHaveLength(14);
  });
});
