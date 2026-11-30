import { z } from "zod";
import { categorySchema } from "./categories";
import { idSchema, localDateSchema, paiseSchema, totalPaiseSchema } from "./common";
import { limitStatusSchema } from "./summary";

export const budgetSchema = z.object({
  id: idSchema,
  /** Null = overall cap. */
  categoryId: idSchema.nullable(),
  /** 0 = limit removed from this cycle on. */
  amountPaise: z.int().nonnegative(),
  /** Start date of the first cycle this limit applies to. */
  effectiveFromCycle: localDateSchema,
});

/** GET /budgets?cycle= and GET /summary?cycle= — a cycle start date. */
export const cycleQuerySchema = z.object({ cycle: localDateSchema });

/**
 * PUT /budgets — sets a limit from the current cycle on (history untouched).
 * `categoryId: null` is the overall cap; `amountPaise: null` removes the limit.
 */
export const budgetSetSchema = z.object({
  categoryId: idSchema.nullable(),
  amountPaise: paiseSchema.nullable(),
});

export const budgetRowSchema = z.object({
  category: categorySchema,
  limitPaise: totalPaiseSchema.nullable(),
  spentPaise: totalPaiseSchema,
  status: limitStatusSchema,
});

export const budgetsViewSchema = z.object({
  cycleStart: localDateSchema,
  capPaise: totalPaiseSchema.nullable(),
  spentPaise: totalPaiseSchema,
  capStatus: limitStatusSchema,
  rows: z.array(budgetRowSchema),
  /** Sum of all per-category limits. */
  allocatedPaise: totalPaiseSchema,
});

export type BudgetSetInput = z.input<typeof budgetSetSchema>;
export type BudgetsView = z.infer<typeof budgetsViewSchema>;
export type BudgetRow = z.infer<typeof budgetRowSchema>;
