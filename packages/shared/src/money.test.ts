import { describe, expect, it } from "vitest";
import {
  formatCompactPaise,
  formatPaise,
  formatPaiseNumber,
  parseRupeesToPaise,
  signedPaise,
} from "./money";

describe("formatPaise", () => {
  it("uses Indian digit grouping", () => {
    expect(formatPaise(12_345_678_00)).toBe("₹1,23,45,678");
    expect(formatPaise(1_00_000_00)).toBe("₹1,00,000");
  });

  it("shows paise only when there are any", () => {
    expect(formatPaise(123450)).toBe("₹1,234.50");
    expect(formatPaise(120000)).toBe("₹1,200");
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(0)).toBe("₹0");
  });

  it("round: whole rupees", () => {
    expect(formatPaise(123450, { round: true })).toBe("₹1,235");
  });

  it("negative uses a real minus sign; signed adds +", () => {
    expect(formatPaise(-120000)).toBe("−₹1,200");
    expect(formatPaise(120000, { signed: true })).toBe("+₹1,200");
    expect(formatPaise(0, { signed: true })).toBe("₹0");
  });
});

describe("other formats", () => {
  it("formatPaiseNumber: digits only, rounded", () => {
    expect(formatPaiseNumber(123450)).toBe("1,235");
    expect(formatPaiseNumber(10_00_000_00)).toBe("10,00,000");
  });

  it("formatCompactPaise: Indian units", () => {
    expect(formatCompactPaise(20_000_00)).toBe("₹20K");
    expect(formatCompactPaise(1_20_000_00)).toBe("₹1.2L");
    expect(formatCompactPaise(-20_000_00)).toBe("−₹20K");
  });
});

describe("signedPaise", () => {
  it("income is in, everything else is out", () => {
    expect(signedPaise("income", 500)).toBe(500);
    expect(signedPaise("expense", 500)).toBe(-500);
    expect(signedPaise("investment", 500)).toBe(-500);
  });
});

describe("parseRupeesToPaise", () => {
  it.each([
    ["250", 25000],
    ["99.5", 9950],
    ["99.50", 9950],
    ["1,234.5", 123450],
    ["₹ 1234", 123400],
    ["  12 ", 1200],
    ["0.01", 1],
    ["5.", 500],
  ])("%j → %i paise", (input, paise) => {
    expect(parseRupeesToPaise(input)).toBe(paise);
  });

  it.each(["", "0", "0.00", "abc", "-5", "1.234", ".5", "1e3", "12,34,56,78,90,12,345"])(
    "%j → null",
    (input) => {
      expect(parseRupeesToPaise(input)).toBeNull();
    },
  );
});
