// Fixed vocabularies and limits shared by API, web and mobile. Schemas and
// types are built from these arrays, so adding a value here is the only change
// needed to support it everywhere (plus a migration if it's stored).

/**
 * expense    — spending; counts toward Spent, caps and pace.
 * income     — money in.
 * investment — money put away (SIP, stocks, PPF…). Not spending: it never
 *              touches caps or pace, but it does come out of "Kept".
 */
export const TX_TYPES = ["expense", "income", "investment"] as const;
export type TxType = (typeof TX_TYPES)[number];

/** Short labels for switches and filters. */
export const TX_TYPE_LABELS: Record<TxType, string> = {
  expense: "Expense",
  income: "Income",
  investment: "Invest",
};

/** Nouns for sentences ("Investment of ₹5,000 added…"). */
export const TX_TYPE_NOUNS: Record<TxType, string> = {
  expense: "Expense",
  income: "Income",
  investment: "Investment",
};

/**
 * How an entry was made. manual — typed into the form (including a rule-based
 * "Describe it" fill); ai — the form was pre-filled by the AI parser, then reviewed.
 */
export const TX_SOURCES = ["manual", "ai"] as const;
export type TxSource = (typeof TX_SOURCES)[number];

export const PAYMENT_METHODS = ["upi", "card", "cash", "bank", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  bank: "Bank",
  other: "Other",
};

/** Decorative only; the label carries the meaning. */
export const PAYMENT_METHOD_EMOJI: Record<PaymentMethod, string> = {
  upi: "📲",
  card: "💳",
  cash: "💵",
  bank: "🏦",
  other: "🪙",
};

/** A category's kind matches the transaction type it can be used with. */
export const CATEGORY_KINDS = TX_TYPES;
export type CategoryKind = TxType;

/** The category kind a transaction type picks from. */
export const categoryKindFor = (type: TxType): CategoryKind => type;

/**
 * fixed    — roughly the same every cycle (rent, EMI). The forecast counts it
 *            once instead of projecting it forward.
 * flexible — day-to-day spending; projected at the current run-rate.
 * Only meaningful for expense categories; others are always "flexible".
 */
export const CATEGORY_NATURES = ["fixed", "flexible"] as const;
export type CategoryNature = (typeof CATEGORY_NATURES)[number];

export const DEVICE_PLATFORMS = ["web", "android"] as const;

/**
 * Why an auth request failed, so clients can pick the right screen:
 * invalid   — wrong code or PIN (try again)
 * cooldown  — too many attempts; wait until `retryAt`
 * untrusted — this device needs an authenticator code first
 * expired   — the challenge or session ran out; start again
 * mismatch  — a new authenticator's code didn't match while re-linking
 */
export const AUTH_ERROR_REASONS = [
  "invalid",
  "cooldown",
  "untrusted",
  "expired",
  "mismatch",
] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

/** Android auto-lock choices, in seconds (0 = immediately). */
export const AUTO_LOCK_OPTIONS = [0, 30, 60, 300] as const;
export type AutoLockSeconds = (typeof AUTO_LOCK_OPTIONS)[number];
export const DEFAULT_AUTO_LOCK_SECONDS: AutoLockSeconds = 60;

export const DEFAULT_TIMEZONE = "Asia/Kolkata";
export const DEFAULT_CYCLE_START_DAY = 7;

export const LIMITS = {
  /** ₹10 crore — far above any real entry, well inside Number.MAX_SAFE_INTEGER. */
  maxAmountPaise: 10_000_000_000,
  categoryName: 40,
  note: 200,
  /** "Describe it" text. */
  describe: 300,
  search: 100,
  email: 254,
  pinLength: 6,
  totpDigits: 6,
  backupCodeCount: 8,
  /** Backup codes are 8 characters, shown as XXXX-XXXX. */
  backupCodeLength: 8,
  pageSizeDefault: 40,
  pageSizeMax: 100,
} as const;
