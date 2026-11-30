import { addDays, parseLocalDate } from "./dates";
import type { Category, LocalDate, PaymentMethod, TxType } from "./types";

/**
 * Turns "450 swiggy dinner yesterday, upi" into a draft entry.
 *
 * Rule-based on purpose: it is the offline fallback and the mock for the
 * future `/api/parse` (Workers AI). It never guesses: a field it can't find
 * stays null so the review form can ask for it.
 */
export interface EntryDraft {
  type: TxType | null;
  amountPaise: number | null;
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
  occurredOn: LocalDate | null;
  note: string;
}

/** Keywords per default category key. User-made categories match on their own name. */
const CATEGORY_WORDS: Record<string, string[]> = {
  food: [
    "swiggy",
    "zomato",
    "dinner",
    "lunch",
    "breakfast",
    "restaurant",
    "cafe",
    "coffee",
    "tea",
    "chai",
    "pizza",
    "burger",
    "biryani",
    "snacks",
    "dominos",
    "kfc",
    "mcdonalds",
    "starbucks",
    "food",
    "eating out",
  ],
  groceries: [
    "grocery",
    "groceries",
    "vegetables",
    "veggies",
    "fruits",
    "milk",
    "blinkit",
    "zepto",
    "instamart",
    "bigbasket",
    "dmart",
    "kirana",
  ],
  transport: [
    "uber",
    "ola",
    "rapido",
    "auto",
    "cab",
    "taxi",
    "metro",
    "bus",
    "train",
    "irctc",
    "parking",
    "toll",
  ],
  fuel: ["petrol", "diesel", "fuel", "cng"],
  shopping: ["amazon", "flipkart", "myntra", "ajio", "shopping", "clothes", "shoes", "shirt"],
  entertainment: ["movie", "movies", "bookmyshow", "pvr", "concert", "game", "games"],
  health: [
    "medicine",
    "medicines",
    "pharmacy",
    "doctor",
    "hospital",
    "apollo",
    "pharmeasy",
    "lab test",
    "checkup",
  ],
  personal: ["haircut", "salon", "spa", "grooming"],
  household: ["cleaning", "maid", "repair", "plumber", "electrician", "furniture"],
  travel: ["flight", "hotel", "trip", "airbnb", "makemytrip", "goibibo", "vacation"],
  education: ["course", "books", "book", "udemy", "tuition", "school fees", "college fees"],
  gifts: ["gift", "donation", "charity"],
  rent: ["rent"],
  bills: ["electricity", "water bill", "gas", "bill", "bills"],
  mobile: ["recharge", "jio", "airtel", "broadband", "wifi", "internet"],
  subscriptions: [
    "netflix",
    "spotify",
    "prime",
    "hotstar",
    "youtube premium",
    "subscription",
    "icloud",
  ],
  emi: ["emi", "loan"],
  insurance: ["insurance", "premium", "lic"],
  salary: ["salary", "payday"],
  freelance: ["freelance", "client", "invoice"],
  interest: ["interest", "dividend", "dividends"],
  "gifts-in": ["gift"],
  "mutual-funds": ["sip", "mutual fund", "mutual funds", "mf", "index fund"],
  stocks: ["stocks", "stock", "shares", "zerodha"],
  ppf: ["ppf"],
  nps: ["nps"],
  "fd-rd": ["fd", "rd", "fixed deposit", "recurring deposit"],
  gold: ["gold"],
  crypto: ["crypto", "bitcoin", "btc", "eth"],
};

const TYPE_WORDS: [TxType, string[]][] = [
  ["investment", ["invest", "invested", "investing", "investment", "bought units"]],
  ["income", ["got", "received", "credited", "earned", "salary", "bonus"]],
];

const METHOD_WORDS: [PaymentMethod, string[]][] = [
  ["upi", ["upi", "gpay", "google pay", "phonepe", "paytm", "bhim"]],
  ["card", ["card", "credit card", "debit card", "cc"]],
  ["cash", ["cash"]],
  ["bank", ["bank", "neft", "imps", "rtgs", "netbanking", "net banking", "account"]],
];

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Words dropped from the note once their meaning has been taken. */
const FILLER = new Set(
  "a an the on for at via using with by from to in of and paid pay spent spend spending rs inr rupees bucks today yesterday ago last day days before got received credited earned invest invested investing into put".split(
    " ",
  ),
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (w: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}(?=$|[^\\p{L}\\p{N}])`, "iu");
const has = (text: string, words: string[]) => words.some((w) => wordRe(w).test(text));

const AMOUNT_RE =
  /(₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?\s*(k|thousand|l|lakh|lakhs|lac|cr|crore)?(?![\p{L}\p{N}])/giu;
const MULT: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  l: 1e5,
  lakh: 1e5,
  lakhs: 1e5,
  lac: 1e5,
  cr: 1e7,
  crore: 1e7,
};

function findAmount(text: string): { paise: number; match: string } | null {
  let best: { paise: number; match: string; score: number } | null = null;
  for (const m of text.matchAll(AMOUNT_RE)) {
    const after = text.slice(m.index! + m[0].length);
    if (/^\s*(st|nd|rd|th|days?|weeks?|am|pm)\b/i.test(after)) continue; // "3 days ago", "12th"
    const rupees = Number(m[2]!.replace(/,/g, "") + (m[3] ?? ""));
    const paise = Math.round(rupees * (m[4] ? MULT[m[4].toLowerCase()]! : 1) * 100);
    if (!Number.isSafeInteger(paise) || paise <= 0) continue;
    const score = m[1] || m[4] ? 2 : 1; // ₹500 / 5k beat a bare number
    if (!best || score > best.score) best = { paise, match: m[0], score };
  }
  return best && { paise: best.paise, match: best.match };
}

function findDate(text: string, today: LocalDate): { date: LocalDate; match: RegExp } | null {
  const rules: [RegExp, (m: RegExpMatchArray) => LocalDate | null][] = [
    [/\bday before yesterday\b/i, () => addDays(today, -2)],
    [/\byesterday\b/i, () => addDays(today, -1)],
    [/\btoday\b|\btonight\b|\bthis morning\b/i, () => today],
    [/\b(\d{1,2})\s*days?\s*ago\b/i, (m) => addDays(today, -Number(m[1]))],
    [
      new RegExp(`\\b(?:last\\s+|on\\s+)?(${WEEKDAYS.join("|")})\\b`, "i"),
      (m) => {
        const want = WEEKDAYS.indexOf(m[1]!.toLowerCase());
        const { y, m: mo, d } = parseLocalDate(today);
        const now = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
        const back = (now - want + 7) % 7 || 7; // always the most recent past one
        return addDays(today, -back);
      },
    ],
  ];
  for (const [re, fn] of rules) {
    const m = text.match(re);
    const date = m && fn(m);
    if (date && date <= today) return { date, match: re };
  }
  return null;
}

type CategoryLike = Pick<Category, "id" | "name" | "kind" | "archivedAt">;

function scoreCategory(text: string, c: CategoryLike): number {
  const words = CATEGORY_WORDS[c.id] ?? [];
  const nameWords = c.name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && w !== "and");
  let score = 0;
  for (const w of words) if (wordRe(w).test(text)) score += w.includes(" ") ? 3 : 2;
  for (const w of nameWords) if (wordRe(w).test(text)) score += 1;
  return score;
}

export function parseEntryText(
  input: string,
  { categories, today }: { categories: readonly CategoryLike[]; today: LocalDate },
): EntryDraft {
  const text = input.trim().replace(/\s+/g, " ");
  const amount = findAmount(text);
  const date = findDate(text, today);
  const method = METHOD_WORDS.find(([, w]) => has(text, w))?.[0] ?? null;

  const live = categories.filter((c) => !c.archivedAt);
  const scored = live
    .map((c) => ({ c, score: scoreCategory(text, c) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  // An explicit word ("got", "invested") wins; otherwise the best category decides.
  const explicit = TYPE_WORDS.find(([, w]) => has(text, w))?.[0] ?? null;
  const type: TxType | null =
    explicit ?? (scored[0] ? (scored[0].c.kind as TxType) : amount ? "expense" : null);
  const category = type ? (scored.find((x) => x.c.kind === type)?.c ?? null) : null;

  // Note = what's left once amount, date, method and filler are taken out.
  let rest = text;
  if (amount) rest = rest.replace(amount.match, " ");
  if (date) rest = rest.replace(date.match, " ");
  for (const [, words] of METHOD_WORDS) for (const w of words) rest = rest.replace(wordRe(w), "$1");
  const note = rest
    .split(/[\s,;]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w && !FILLER.has(w.toLowerCase()) && !/^\d+$/.test(w))
    .join(" ");

  return {
    type,
    amountPaise: amount?.paise ?? null,
    categoryId: category?.id ?? null,
    paymentMethod: method,
    occurredOn: date?.date ?? null,
    note: (note.charAt(0).toUpperCase() + note.slice(1)).slice(0, 140),
  };
}
