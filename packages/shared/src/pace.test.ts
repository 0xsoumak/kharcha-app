import { describe, expect, it } from "vitest";
import type { CycleProgress } from "./cycle";
import { dailyAllowance, daysLeftInCycle, forecastSpend, steadyPaceToday } from "./pace";

const cycle = { days: 30 };
const at = (elapsed: number): CycleProgress => ({
  phase: "current",
  elapsed,
  ratio: elapsed / 30,
});
const past: CycleProgress = { phase: "past", elapsed: 30, ratio: 1 };
const future: CycleProgress = { phase: "future", elapsed: 0, ratio: 0 };

describe("forecastSpend", () => {
  it("counts fixed spend once and projects flexible spend at its run-rate", () => {
    // ₹20,000 rent + ₹9,000 flexible over 10 days → 20,000 + 900/day × 30
    expect(
      forecastSpend({ fixedPaise: 20_000_00, flexiblePaise: 9_000_00, progress: at(10), cycle }),
    ).toBe(47_000_00);
  });

  it("on day one, projects that day's flexible spend across the cycle", () => {
    expect(forecastSpend({ fixedPaise: 0, flexiblePaise: 500_00, progress: at(1), cycle })).toBe(
      15_000_00,
    );
  });

  it("on the last day, equals actual spend", () => {
    expect(forecastSpend({ fixedPaise: 100, flexiblePaise: 900, progress: at(30), cycle })).toBe(
      1000,
    );
  });

  it("rounds to whole paise", () => {
    expect(forecastSpend({ fixedPaise: 0, flexiblePaise: 100, progress: at(7), cycle })).toBe(429);
  });

  it("past cycles: what was spent; future cycles: nothing yet", () => {
    expect(forecastSpend({ fixedPaise: 300, flexiblePaise: 700, progress: past, cycle })).toBe(
      1000,
    );
    expect(forecastSpend({ fixedPaise: 0, flexiblePaise: 0, progress: future, cycle })).toBe(0);
  });
});

describe("steadyPaceToday", () => {
  it("spreads the cap evenly by days elapsed", () => {
    expect(steadyPaceToday(30_000_00, at(10))).toBe(10_000_00);
    expect(steadyPaceToday(1000, at(1))).toBe(33);
    expect(steadyPaceToday(30_000_00, past)).toBe(30_000_00);
  });

  it("null without a cap", () => {
    expect(steadyPaceToday(null, at(10))).toBeNull();
  });
});

describe("daysLeftInCycle / dailyAllowance", () => {
  it("counts today as a day left", () => {
    expect(daysLeftInCycle(at(1), cycle)).toBe(30);
    expect(daysLeftInCycle(at(30), cycle)).toBe(1);
    expect(daysLeftInCycle(past, cycle)).toBe(0);
    expect(daysLeftInCycle(future, cycle)).toBe(30);
  });

  it("splits what's left evenly, rounding down", () => {
    expect(dailyAllowance(10_000, at(21), cycle)).toBe(1000);
    expect(dailyAllowance(1000, at(28), cycle)).toBe(333);
  });

  it("null without a cap, when over, or when the cycle is over", () => {
    expect(dailyAllowance(null, at(10), cycle)).toBeNull();
    expect(dailyAllowance(-1, at(10), cycle)).toBeNull();
    expect(dailyAllowance(1000, past, cycle)).toBeNull();
  });
});
