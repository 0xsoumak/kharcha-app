import { describe, expect, it } from "vitest";
import { isRangePreset, presetDates, rangeLabel, rangeQuery } from "./ranges";

describe("presetDates", () => {
  const today = "2026-05-31";

  it("counts back whole months, clamping to the shorter month", () => {
    // 31 May − 3 months = 28 Feb, so the range starts the day after.
    expect(presetDates("3m", today, 1)).toEqual({ from: "2026-03-01", to: today });
    expect(presetDates("12m", today, 1)).toEqual({ from: "2025-06-01", to: today });
    expect(presetDates("6m", "2026-01-15", 1)).toEqual({ from: "2025-07-16", to: "2026-01-15" });
  });

  it("covers days, the year and cycles", () => {
    expect(presetDates("7d", today, 1)).toEqual({ from: "2026-05-25", to: today });
    expect(presetDates("30d", today, 1)).toEqual({ from: "2026-05-02", to: today });
    expect(presetDates("ytd", today, 1)).toEqual({ from: "2026-01-01", to: today });
    expect(presetDates("cycle", today, 1)).toEqual({ from: "2026-05-01", to: today });
    expect(presetDates("last-cycle", today, 1)).toEqual({ from: "2026-04-01", to: "2026-04-30" });
    expect(presetDates("all", today, 1)).toBeUndefined();
  });
});

describe("rangeQuery", () => {
  const today = "2026-12-06";

  it("asks for whole cycles by their start", () => {
    expect(rangeQuery({ preset: "cycle" }, today, 1)).toEqual({ cycle: "2026-12-01" });
    expect(rangeQuery({ preset: "last-cycle" }, today, 1)).toEqual({ cycle: "2026-11-01" });
    expect(rangeQuery({ preset: "all" }, today, 1)).toEqual({ cycle: "all" });
  });

  it("asks for other ranges by their days", () => {
    expect(rangeQuery({ preset: "7d" }, today, 1)).toEqual({
      cycle: "custom",
      from: "2026-11-30",
      to: today,
    });
    expect(rangeQuery({ preset: "custom", from: "2026-01-01", to: "2026-02-01" }, today)).toEqual({
      cycle: "custom",
      from: "2026-01-01",
      to: "2026-02-01",
    });
  });
});

describe("labels", () => {
  it("names presets and spells out custom ranges", () => {
    expect(rangeLabel({ preset: "3m" }, "2026-12-06")).toBe("Last 3 months");
    expect(isRangePreset("ytd")).toBe(true);
    expect(isRangePreset("nope")).toBe(false);
    expect(isRangePreset(null)).toBe(false);
  });
});
