import { LIMITS, type TxType } from "./constants";

// All money is integer paise (₹1 = 100 paise). Amounts are stored positive;
// direction comes from the transaction type.

const whole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const fractional = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const plain = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export interface FormatMoneyOptions {
  /** Prefix positive values with "+". */
  signed?: boolean;
  /** Always round to whole rupees. */
  round?: boolean;
}

/** 123450 → "₹1,234.50"; 120000 → "₹1,200". Indian digit grouping. */
export function formatPaise(paise: number, opts: FormatMoneyOptions = {}): string {
  const hasFraction = !opts.round && paise % 100 !== 0;
  const f = hasFraction ? fractional : whole;
  const text = f.format(Math.abs(paise) / 100);
  if (paise < 0) return `−${text}`;
  if (opts.signed && paise > 0) return `+${text}`;
  return text;
}

/** Digits only, grouped: 123450 → "1,235". */
export function formatPaiseNumber(paise: number): string {
  return plain.format(Math.round(paise / 100));
}

const compact = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Axis/label style, Indian units: 2000000 → "₹20K", 12000000 → "₹1.2L". */
export function formatCompactPaise(paise: number): string {
  const text = compact.format(Math.abs(paise) / 100);
  return paise < 0 ? `−${text}` : text;
}

/**
 * Signed paise for display and running balances: income is money in (+),
 * expenses and investments are money out (−).
 */
export function signedPaise(type: TxType, amountPaise: number): number {
  return type === "income" ? amountPaise : -amountPaise;
}

/** "1,234.5" / "₹ 1234" → paise. Null unless it's a valid amount above zero and within limits. */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [rupees = "0", fraction = ""] = cleaned.split(".");
  const paise = Number(rupees) * 100 + Number((fraction + "00").slice(0, 2));
  return paise > 0 && paise <= LIMITS.maxAmountPaise ? paise : null;
}
