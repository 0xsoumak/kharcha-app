// "Describe it": free text → a draft for the review form, with Workers AI
// doing the reading and the rule-based parser as both safety net and fallback.
//
// The model only ever picks from what we offer it (the user's category ids,
// the fixed types and methods) and returns JSON against a schema; every field
// is checked again here. Nothing it says is saved without the user reviewing
// the form, and a field it can't back up stays null rather than guessed.
import {
  addDays,
  categoryKindFor,
  LIMITS,
  localDateSchema,
  parseEntryText,
  PAYMENT_METHODS,
  TX_TYPES,
  type Category,
  type EntryDraft,
  type LocalDate,
  type ParsedEntry,
  type PaymentMethod,
  type TxType,
} from "@kharcha/shared";
import { z } from "zod";

/** The Workers AI binding, as much of it as we use (model names stay strings). */
export interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/** Small, fast mixture-of-experts model (≈ 4B active); thousands of parses fit the free tier. */
export const DESCRIBE_MODEL = "@cf/google/gemma-4-26b-a4b-it";
/** Past this the form falls back to the rules rather than keep the user waiting. */
const AI_TIMEOUT_MS = 8000;
/** How far back a parsed date may go (older entries are typed by hand). */
const MAX_DAYS_BACK = 366;

const aiReplySchema = z.object({
  type: z.enum(TX_TYPES).nullable(),
  amountRupees: z.number().nullable(),
  categoryId: z.string().nullable(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable(),
  date: z.string().nullable(),
  note: z.string().nullable(),
});
type AiReply = z.infer<typeof aiReplySchema>;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function prompt(categories: readonly Category[], today: LocalDate) {
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];
  const list = categories.map((c) => `- ${c.id}: ${c.name} (${c.kind})`).join("\n");
  return `You turn one short note about money in India into a draft entry for a personal expense tracker. Reply with JSON only.

Today is ${weekday}, ${today}.

Fields:
- type: "expense" (money spent), "income" (money received: salary, refund, cashback, gift) or "investment" (money put away: SIP, mutual fund, stocks, PPF, FD, gold). null if unclear.
- amountRupees: the amount in rupees as a number ("2.5k" = 2500, "1.2L" or "1.2 lakh" = 120000, "₹450.50" = 450.5). null if there is no amount. Never invent one.
- categoryId: the id of the best category below whose kind matches the type. null if none fits well.
- paymentMethod: "upi" (GPay, PhonePe, Paytm, UPI), "card" (credit/debit card), "cash", "bank" (NEFT, IMPS, transfer, auto-debit), "other". null if not said.
- date: YYYY-MM-DD when it happened, worked out from words like "yesterday" or "last friday". null if not said (it means today). Never a future date.
- note: a short label for the entry, 1–5 words, e.g. "Swiggy dinner" or "Petrol". Leave out the amount, date and payment method. Empty string if nothing is left.

Categories (id: name (kind)):
${list}`;
}

/** Calls the model; null on any failure, timeout or unusable reply. */
async function askModel(
  ai: AiBinding,
  text: string,
  categories: readonly Category[],
  today: LocalDate,
): Promise<AiReply | null> {
  const schema = {
    type: "object",
    properties: {
      type: { type: ["string", "null"], enum: [...TX_TYPES, null] },
      amountRupees: { type: ["number", "null"] },
      categoryId: { type: ["string", "null"], enum: [...categories.map((c) => c.id), null] },
      paymentMethod: { type: ["string", "null"], enum: [...PAYMENT_METHODS, null] },
      date: { type: ["string", "null"] },
      note: { type: ["string", "null"] },
    },
    required: ["type", "amountRupees", "categoryId", "paymentMethod", "date", "note"],
    additionalProperties: false,
  };
  const call = ai.run(DESCRIBE_MODEL, {
    messages: [
      { role: "system", content: prompt(categories, today) },
      { role: "user", content: text },
    ],
    response_format: { type: "json_schema", json_schema: { name: "entry", schema, strict: true } },
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0,
    max_completion_tokens: 200,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), AI_TIMEOUT_MS);
  });
  try {
    const out = await Promise.race([call, timeout]);
    if (out == null) return null;
    const parsed = aiReplySchema.safeParse(JSON.parse(replyText(out)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The model's message, from either reply shape Workers AI uses. */
function replyText(out: unknown): string {
  const o = out as {
    response?: unknown;
    choices?: { message?: { content?: unknown } }[];
  };
  const content = o.choices?.[0]?.message?.content ?? o.response;
  if (typeof content === "string") return content;
  if (content && typeof content === "object") return JSON.stringify(content);
  throw new Error("No reply");
}

/** Keeps only what checks out; anything else falls back to the rules' answer. */
function merge(
  ai: AiReply,
  rules: EntryDraft,
  categories: readonly Category[],
  today: LocalDate,
): ParsedEntry {
  const type: TxType | null = ai.type ?? rules.type;

  const paise = ai.amountRupees === null ? null : Math.round(ai.amountRupees * 100);
  const amountPaise =
    paise !== null && paise > 0 && paise <= LIMITS.maxAmountPaise ? paise : rules.amountPaise;

  // A category must exist, be live and match the type; else the rules' pick if that matches.
  const fits = (id: string | null) =>
    !!id &&
    !!type &&
    categories.some((c) => c.id === id && !c.archivedAt && c.kind === categoryKindFor(type));
  const categoryId = fits(ai.categoryId)
    ? ai.categoryId
    : fits(rules.categoryId)
      ? rules.categoryId
      : null;

  const date = localDateSchema.safeParse(ai.date);
  const occurredOn =
    date.success && date.data <= today && date.data >= addDays(today, -MAX_DAYS_BACK)
      ? date.data
      : rules.occurredOn;

  const paymentMethod: PaymentMethod | null = ai.paymentMethod ?? rules.paymentMethod;
  const note = (ai.note ?? "").trim().slice(0, LIMITS.note) || rules.note;

  return { type, amountPaise, categoryId, paymentMethod, occurredOn, note, source: "ai" };
}

/** AI when it's available and answers sensibly; the rule-based parser otherwise. */
export async function describeEntry(
  ai: AiBinding | undefined,
  text: string,
  categories: readonly Category[],
  today: LocalDate,
): Promise<ParsedEntry> {
  const live = categories.filter((c) => !c.archivedAt);
  const rules = parseEntryText(text, { categories: live, today });
  const reply = ai ? await askModel(ai, text, live, today) : null;
  return reply ? merge(reply, rules, live, today) : { ...rules, source: "rules" };
}
