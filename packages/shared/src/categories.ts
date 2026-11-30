import type { CategoryKind, CategoryNature } from "./types";

export interface DefaultCategory {
  key: string;
  name: string;
  kind: CategoryKind;
  nature: CategoryNature;
  emoji: string;
}

/**
 * Starting set for a new user — common Indian household categories.
 * Fixed = roughly the same every cycle; the forecast counts these once
 * instead of projecting them forward.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  // Day-to-day
  { key: "food", name: "Food & dining", kind: "expense", nature: "flexible", emoji: "🍽️" },
  { key: "groceries", name: "Groceries", kind: "expense", nature: "flexible", emoji: "🛒" },
  { key: "transport", name: "Transport", kind: "expense", nature: "flexible", emoji: "🛺" },
  { key: "fuel", name: "Fuel", kind: "expense", nature: "flexible", emoji: "⛽" },
  { key: "shopping", name: "Shopping", kind: "expense", nature: "flexible", emoji: "🛍️" },
  { key: "entertainment", name: "Entertainment", kind: "expense", nature: "flexible", emoji: "🎬" },
  { key: "health", name: "Health", kind: "expense", nature: "flexible", emoji: "💊" },
  { key: "personal", name: "Personal care", kind: "expense", nature: "flexible", emoji: "💇" },
  { key: "household", name: "Household", kind: "expense", nature: "flexible", emoji: "🧹" },
  { key: "travel", name: "Travel", kind: "expense", nature: "flexible", emoji: "✈️" },
  { key: "education", name: "Education", kind: "expense", nature: "flexible", emoji: "📚" },
  { key: "gifts", name: "Gifts & donations", kind: "expense", nature: "flexible", emoji: "🎁" },
  // Fixed monthly
  { key: "rent", name: "Rent", kind: "expense", nature: "fixed", emoji: "🏠" },
  { key: "bills", name: "Bills & utilities", kind: "expense", nature: "fixed", emoji: "💡" },
  { key: "mobile", name: "Mobile & internet", kind: "expense", nature: "fixed", emoji: "📱" },
  { key: "subscriptions", name: "Subscriptions", kind: "expense", nature: "fixed", emoji: "🔁" },
  { key: "emi", name: "EMI & loans", kind: "expense", nature: "fixed", emoji: "🏦" },
  { key: "insurance", name: "Insurance", kind: "expense", nature: "fixed", emoji: "🛡️" },
  { key: "other", name: "Other", kind: "expense", nature: "flexible", emoji: "📦" },
  // Income
  { key: "salary", name: "Salary", kind: "income", nature: "fixed", emoji: "💼" },
  { key: "freelance", name: "Freelance", kind: "income", nature: "flexible", emoji: "💻" },
  {
    key: "interest",
    name: "Interest & dividends",
    kind: "income",
    nature: "flexible",
    emoji: "📈",
  },
  { key: "gifts-in", name: "Gifts received", kind: "income", nature: "flexible", emoji: "🎉" },
  { key: "other-income", name: "Other income", kind: "income", nature: "flexible", emoji: "💰" },
  // Investing — where the money goes
  {
    key: "mutual-funds",
    name: "Mutual funds / SIP",
    kind: "investment",
    nature: "flexible",
    emoji: "🌱",
  },
  { key: "stocks", name: "Stocks", kind: "investment", nature: "flexible", emoji: "📊" },
  { key: "ppf", name: "PPF", kind: "investment", nature: "flexible", emoji: "🏛️" },
  { key: "nps", name: "NPS", kind: "investment", nature: "flexible", emoji: "🧓" },
  { key: "fd-rd", name: "FD / RD", kind: "investment", nature: "flexible", emoji: "🔒" },
  { key: "gold", name: "Gold", kind: "investment", nature: "flexible", emoji: "🥇" },
  { key: "crypto", name: "Crypto", kind: "investment", nature: "flexible", emoji: "🪙" },
  {
    key: "other-investment",
    name: "Other investment",
    kind: "investment",
    nature: "flexible",
    emoji: "🧺",
  },
];

/** Curated picks for the emoji picker (any emoji can also be typed). */
export const SUGGESTED_EMOJIS: readonly string[] = [
  "🍽️",
  "🍕",
  "☕",
  "🍺",
  "🛒",
  "🥦",
  "🛺",
  "🚕",
  "🚇",
  "⛽",
  "🚗",
  "🛵",
  "🛍️",
  "👕",
  "👟",
  "🎬",
  "🎮",
  "🎵",
  "💊",
  "🏥",
  "🏋️",
  "💇",
  "🧴",
  "🧹",
  "🔧",
  "✈️",
  "🏖️",
  "🏨",
  "📚",
  "🎓",
  "🎁",
  "🙏",
  "🏠",
  "💡",
  "💧",
  "🔥",
  "📱",
  "🌐",
  "🔁",
  "🏦",
  "🛡️",
  "👶",
  "🐾",
  "🪴",
  "💼",
  "💻",
  "📈",
  "💸",
  "🎉",
  "💰",
  "🪙",
  "📦",
];

/** First grapheme of `input` if it contains an emoji, else null. */
export function firstEmoji(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const first = seg.segment(trimmed)[Symbol.iterator]().next().value?.segment;
  return first && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first) ? first : null;
}
