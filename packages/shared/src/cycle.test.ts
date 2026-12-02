import { describe, expect, it } from "vitest";
import {
  cycleFor,
  cycleProgress,
  isCycleStart,
  isInCycle,
  isValidCycleStartDay,
  shiftCycle,
} from "./cycle";
import { addDays, diffDays } from "./dates";

describe("cycleFor", () => {
  it("runs from the start day to the day before the next one", () => {
    expect(cycleFor("2026-11-30", 7)).toEqual({ start: "2026-11-07", end: "2026-12-06", days: 30 });
  });

  it("is inclusive on both ends", () => {
    expect(cycleFor("2026-11-07", 7).start).toBe("2026-11-07");
    expect(cycleFor("2026-12-06", 7).start).toBe("2026-11-07");
    expect(cycleFor("2026-11-06", 7).start).toBe("2026-10-07");
  });

  it("defaults to calendar months (the 1st)", () => {
    expect(cycleFor("2026-11-30").start).toBe("2026-11-01");
  });

  it("start day 1 matches calendar months", () => {
    expect(cycleFor("2026-02-15", 1)).toEqual({ start: "2026-02-01", end: "2026-02-28", days: 28 });
  });

  describe("year rollover", () => {
    it("December cycle ends in January", () => {
      expect(cycleFor("2026-12-25", 7)).toEqual({
        start: "2026-12-07",
        end: "2027-01-06",
        days: 31,
      });
    });

    it("early January belongs to the previous year's December cycle", () => {
      expect(cycleFor("2027-01-03", 7).start).toBe("2026-12-07");
    });
  });

  describe("start day beyond the month's length clamps to its last day", () => {
    it("31st in a 30-day month", () => {
      expect(cycleFor("2026-04-30", 31)).toEqual({
        start: "2026-04-30",
        end: "2026-05-30",
        days: 31,
      });
    });

    it("31st in February (non-leap)", () => {
      expect(cycleFor("2026-03-01", 31)).toEqual({
        start: "2026-02-28",
        end: "2026-03-30",
        days: 31,
      });
      expect(cycleFor("2026-02-27", 31).start).toBe("2026-01-31");
      expect(cycleFor("2026-02-27", 31).end).toBe("2026-02-27");
    });

    it("30th and 29th in February (leap year)", () => {
      expect(cycleFor("2028-02-29", 30)).toEqual({
        start: "2028-02-29",
        end: "2028-03-29",
        days: 30,
      });
      expect(cycleFor("2028-02-29", 29).start).toBe("2028-02-29");
      expect(cycleFor("2028-02-28", 29).start).toBe("2028-01-29");
    });

    it("29th in February (non-leap) starts on the 28th", () => {
      expect(cycleFor("2026-02-28", 29).start).toBe("2026-02-28");
    });

    it("leap century rules: 2100 is not a leap year, 2000 is", () => {
      expect(cycleFor("2100-03-01", 31).start).toBe("2100-02-28");
      expect(cycleFor("2000-03-01", 31).start).toBe("2000-02-29");
    });
  });

  it("every start day, every date over 5 years: cycles contain the date, tile with no gaps, and last 28–31 days", () => {
    for (let startDay = 1; startDay <= 31; startDay++) {
      let date = "2025-01-01";
      let prev = cycleFor(date, startDay);
      while (date <= "2029-12-31") {
        const c = cycleFor(date, startDay);
        expect(isInCycle(date, c)).toBe(true);
        expect(diffDays(c.start, c.end) + 1).toBe(c.days);
        expect(c.days).toBeGreaterThanOrEqual(28);
        expect(c.days).toBeLessThanOrEqual(31);
        if (c.start !== prev.start) expect(c.start).toBe(addDays(prev.end, 1));
        prev = c;
        date = addDays(date, 1);
      }
    }
  });
});

describe("shiftCycle", () => {
  const nov = cycleFor("2026-11-30", 7);

  it("moves forward and back, across years", () => {
    expect(shiftCycle(nov, 1, 7).start).toBe("2026-12-07");
    expect(shiftCycle(nov, 2, 7).start).toBe("2027-01-07");
    expect(shiftCycle(nov, -11, 7).start).toBe("2025-12-07");
    expect(shiftCycle(nov, 0, 7)).toEqual(nov);
  });

  it("keeps the clamped start day consistent through short months", () => {
    const jan = cycleFor("2026-01-31", 31);
    expect(shiftCycle(jan, 1, 31).start).toBe("2026-02-28");
    expect(shiftCycle(jan, 2, 31).start).toBe("2026-03-31");
    expect(shiftCycle(shiftCycle(jan, 2, 31), -2, 31)).toEqual(jan);
  });
});

describe("cycleProgress", () => {
  const c = cycleFor("2026-11-30", 7); // 7 Nov – 6 Dec, 30 days

  it("counts today as elapsed", () => {
    expect(cycleProgress(c, "2026-11-07")).toEqual({ phase: "current", elapsed: 1, ratio: 1 / 30 });
    expect(cycleProgress(c, "2026-11-30")).toEqual({
      phase: "current",
      elapsed: 24,
      ratio: 24 / 30,
    });
    expect(cycleProgress(c, "2026-12-06")).toEqual({ phase: "current", elapsed: 30, ratio: 1 });
  });

  it("past and future cycles", () => {
    expect(cycleProgress(c, "2026-12-07")).toEqual({ phase: "past", elapsed: 30, ratio: 1 });
    expect(cycleProgress(c, "2026-11-06")).toEqual({ phase: "future", elapsed: 0, ratio: 0 });
  });
});

describe("start-day helpers", () => {
  it("isValidCycleStartDay", () => {
    expect([1, 7, 28, 31].every(isValidCycleStartDay)).toBe(true);
    expect([0, 32, 7.5, -1, NaN].some(isValidCycleStartDay)).toBe(false);
  });

  it("isCycleStart", () => {
    expect(isCycleStart("2026-11-07", 7)).toBe(true);
    expect(isCycleStart("2026-11-08", 7)).toBe(false);
    expect(isCycleStart("2026-02-28", 31)).toBe(true);
  });
});
