import { describe, expect, it } from "vitest";
import {
  addDays,
  daysInMonth,
  diffDays,
  formatDayMonth,
  formatLongDate,
  formatRelativeDay,
  isValidLocalDate,
  makeLocalDate,
  toLocalDate,
  toUtcTimestamp,
} from "./dates";

describe("toLocalDate (Asia/Kolkata, UTC+5:30)", () => {
  it("rolls over at 18:30 UTC, not midnight UTC", () => {
    expect(toLocalDate(new Date("2026-11-30T18:29:59Z"))).toBe("2026-11-30");
    expect(toLocalDate(new Date("2026-11-30T18:30:00Z"))).toBe("2026-12-01");
  });

  it("handles year rollover", () => {
    expect(toLocalDate(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });

  it("accepts another timezone", () => {
    expect(toLocalDate(new Date("2026-11-30T18:30:00Z"), "UTC")).toBe("2026-11-30");
  });
});

describe("calendar arithmetic", () => {
  it("addDays across month, leap day and year", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("diffDays", () => {
    expect(diffDays("2026-11-07", "2026-12-07")).toBe(30);
    expect(diffDays("2026-12-07", "2026-11-07")).toBe(-30);
    expect(diffDays("2028-02-01", "2028-03-01")).toBe(29);
  });

  it("daysInMonth incl. leap rules", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("makeLocalDate pads", () => {
    expect(makeLocalDate(2026, 3, 5)).toBe("2026-03-05");
  });
});

describe("isValidLocalDate", () => {
  it("accepts real dates", () => {
    expect(isValidLocalDate("2026-11-30")).toBe(true);
    expect(isValidLocalDate("2028-02-29")).toBe(true);
  });

  it("rejects impossible or badly written dates", () => {
    for (const bad of [
      "2026-02-29",
      "2026-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-1-5",
      "30-11-2026",
      "",
      "2026-11-30T00:00",
    ]) {
      expect(isValidLocalDate(bad), bad).toBe(false);
    }
  });
});

describe("formatting", () => {
  it("day and month", () => {
    expect(formatDayMonth("2026-11-07")).toBe("7 Nov");
    expect(formatLongDate("2026-11-07")).toBe("Saturday, 7 November");
  });

  it("relative day", () => {
    expect(formatRelativeDay("2026-11-30", "2026-11-30")).toBe("Today");
    expect(formatRelativeDay("2026-11-29", "2026-11-30")).toBe("Yesterday");
    expect(formatRelativeDay("2026-11-23", "2026-11-30")).toBe("Mon, 23 Nov");
  });

  it("timestamps are UTC ISO", () => {
    expect(toUtcTimestamp(new Date(Date.UTC(2026, 10, 30, 8, 15)))).toBe(
      "2026-11-30T08:15:00.000Z",
    );
  });
});
