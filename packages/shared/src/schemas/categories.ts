import { z } from "zod";
import { firstEmoji } from "../categories";
import { CATEGORY_KINDS, CATEGORY_NATURES, LIMITS } from "../constants";
import { idSchema, nonEmpty, timestampSchema } from "./common";

export const categoryKindSchema = z.enum(CATEGORY_KINDS);
export const categoryNatureSchema = z.enum(CATEGORY_NATURES);

/** Trimmed, inner whitespace collapsed, 1–40 characters. */
export const categoryNameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1, { error: "Give the category a name." })
      .max(LIMITS.categoryName, { error: "Keep the name under 40 characters." }),
  );

/** Keeps only the first emoji of whatever was typed or pasted. */
export const emojiSchema = z.string().transform((s, ctx) => {
  const emoji = firstEmoji(s);
  if (!emoji) {
    ctx.issues.push({ code: "custom", message: "Pick an emoji.", input: s });
    return z.NEVER;
  }
  return emoji;
});

export const categorySchema = z.object({
  id: idSchema,
  name: z.string(),
  kind: categoryKindSchema,
  nature: categoryNatureSchema,
  /** A single emoji. Decorative — the name is always shown beside it. */
  emoji: z.string(),
  sort: z.int(),
  archivedAt: timestampSchema.nullable(),
});

/** POST /categories. Fixed/flexible only means something for spending, so others become flexible. */
export const categoryCreateSchema = z
  .object({
    name: categoryNameSchema,
    kind: categoryKindSchema,
    nature: categoryNatureSchema.default("flexible"),
    emoji: emojiSchema,
  })
  .transform((c) => (c.kind === "expense" ? c : { ...c, nature: "flexible" as const }));

/** PATCH /categories/:id — rename, change emoji or nature, archive/restore. Kind never changes. */
export const categoryPatchSchema = z
  .object({
    name: categoryNameSchema.optional(),
    nature: categoryNatureSchema.optional(),
    emoji: emojiSchema.optional(),
    archived: z.boolean().optional(),
  })
  .refine(nonEmpty, { error: "Nothing to change." });

/** PUT /categories/order — one group's ids in their new order. */
export const categoryOrderSchema = z.object({
  ids: z
    .array(idSchema)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { error: "List each category once." }),
});

export type CategoryCreateInput = z.input<typeof categoryCreateSchema>;
export type CategoryPatchInput = z.input<typeof categoryPatchSchema>;
