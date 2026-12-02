import { z } from "zod";
import { LIMITS, PAYMENT_METHODS, TX_SOURCES, TX_TYPES } from "../constants";
import {
  idSchema,
  localDateSchema,
  nonEmpty,
  paiseSchema,
  queryIntSchema,
  timestampSchema,
  totalPaiseSchema,
} from "./common";

export const txTypeSchema = z.enum(TX_TYPES);
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const describeTextSchema = z
  .string()
  .trim()
  .min(1, { error: "Type what you spent or received." })
  .max(LIMITS.describe, { error: "Keep it under 300 characters." });

export const noteSchema = z
  .string()
  .trim()
  .max(LIMITS.note, { error: "Keep the note under 200 characters." });

export const transactionSchema = z.object({
  id: idSchema,
  type: txTypeSchema,
  /** Integer paise, always positive. */
  amountPaise: paiseSchema,
  /** Null only if the category was never picked (old data). */
  categoryId: idSchema.nullable(),
  paymentMethod: paymentMethodSchema,
  note: z.string(),
  occurredOn: localDateSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});

/**
 * POST /transactions. A category is required. The API also checks what needs
 * the database or today's date: the category exists, belongs to the user, is
 * of the matching kind, and the date isn't in the future.
 */
export const transactionInputSchema = z.object({
  type: txTypeSchema,
  amountPaise: paiseSchema,
  categoryId: idSchema.nullable().transform((id, ctx) => {
    if (id !== null) return id;
    ctx.issues.push({ code: "custom", message: "Pick a category.", input: id });
    return z.NEVER;
  }),
  paymentMethod: paymentMethodSchema,
  note: noteSchema.default(""),
  occurredOn: localDateSchema,
  /** "ai" when the AI parser pre-filled the form; the typed text goes in rawInput. */
  source: z.enum(TX_SOURCES).default("manual"),
  rawInput: describeTextSchema.nullable().default(null),
});

/* ---------- "Describe it": POST /entries/parse ---------- */

/** POST /entries/parse body. */
export const entryParseInputSchema = z.object({ text: describeTextSchema });

/**
 * A draft for the review form. Any field the parser couldn't find is null
 * (never guessed). source says whether the AI or only the rules produced it.
 */
export const entryDraftSchema = z.object({
  type: txTypeSchema.nullable(),
  amountPaise: paiseSchema.nullable(),
  categoryId: idSchema.nullable(),
  paymentMethod: paymentMethodSchema.nullable(),
  occurredOn: localDateSchema.nullable(),
  note: z.string(),
  source: z.enum(["ai", "rules"]),
});

/** PATCH /transactions/:id — any subset of the create fields. */
export const transactionPatchSchema = z
  .object({
    type: txTypeSchema.optional(),
    amountPaise: paiseSchema.optional(),
    categoryId: idSchema.optional(),
    paymentMethod: paymentMethodSchema.optional(),
    note: noteSchema.optional(),
    occurredOn: localDateSchema.optional(),
  })
  .refine(nonEmpty, { error: "Nothing to change." });

/**
 * GET /transactions query string. `cycle` is a cycle start date, "all", or
 * "custom" (then `from`/`to` apply, both inclusive).
 */
export const transactionFiltersSchema = z
  .object({
    cycle: z.union([z.literal("all"), z.literal("custom"), localDateSchema]).default("all"),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    type: txTypeSchema.optional(),
    categoryId: idSchema.optional(),
    method: paymentMethodSchema.optional(),
    /** Only entries of at least this much. */
    minPaise: queryIntSchema.pipe(paiseSchema).optional(),
    q: z.string().trim().max(LIMITS.search).optional(),
    /** Opaque, from the previous page's `nextCursor`. */
    cursor: z.string().max(200).optional(),
    limit: queryIntSchema.min(1).max(LIMITS.pageSizeMax).default(LIMITS.pageSizeDefault),
  })
  .refine((f) => f.cycle === "custom" || (f.from == null && f.to == null), {
    error: "From/to only apply to a custom range.",
    path: ["cycle"],
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    error: "The start date must be on or before the end date.",
    path: ["to"],
  });

export const transactionTotalsSchema = z.object({
  count: z.int().nonnegative(),
  spentPaise: totalPaiseSchema,
  incomePaise: totalPaiseSchema,
  investedPaise: totalPaiseSchema,
});

export const transactionPageSchema = z.object({
  items: z.array(transactionSchema),
  nextCursor: z.string().nullable(),
  /** Totals across every match, not just this page. */
  totals: transactionTotalsSchema,
});

export type TransactionInput = z.input<typeof transactionInputSchema>;
export type ParsedEntry = z.output<typeof entryDraftSchema>;
export type TransactionPatch = z.input<typeof transactionPatchSchema>;
export type TransactionFilters = z.output<typeof transactionFiltersSchema>;
export type TransactionPage = z.infer<typeof transactionPageSchema>;
