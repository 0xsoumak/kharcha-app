import { z } from "zod";
import type { Cycle, CycleProgress } from "../cycle";
import type { CategorySummary, CycleSummary, LimitStatus } from "../summary";
import { categorySchema } from "./categories";
import { anyPaiseSchema, localDateSchema, totalPaiseSchema, type Equals } from "./common";

export const LIMIT_STATUSES = ["none", "ok", "near", "over"] as const;
export const limitStatusSchema = z.enum(LIMIT_STATUSES);

export const cycleSchema = z.object({
  start: localDateSchema,
  end: localDateSchema,
  days: z.int().min(28).max(31),
});

export const cycleProgressSchema = z.object({
  phase: z.enum(["past", "current", "future"]),
  elapsed: z.int().nonnegative(),
  ratio: z.number().min(0).max(1),
});

export const categorySummarySchema = z.object({
  category: categorySchema,
  spentPaise: totalPaiseSchema,
  limitPaise: totalPaiseSchema.nullable(),
  ratio: z.number().nonnegative().nullable(),
  status: limitStatusSchema,
});

/** GET /summary?cycle= */
export const cycleSummarySchema = z.object({
  cycle: cycleSchema,
  progress: cycleProgressSchema,
  spentPaise: totalPaiseSchema,
  incomePaise: totalPaiseSchema,
  investedPaise: totalPaiseSchema,
  investments: z.array(z.object({ category: categorySchema, paise: totalPaiseSchema })),
  keptPaise: anyPaiseSchema,
  capPaise: totalPaiseSchema.nullable(),
  leftPaise: anyPaiseSchema.nullable(),
  capStatus: limitStatusSchema,
  steadyPaiseToday: totalPaiseSchema.nullable(),
  aheadOfPacePaise: anyPaiseSchema.nullable(),
  forecastPaise: totalPaiseSchema,
  categories: z.array(categorySummarySchema),
  daily: z.array(
    z.object({
      date: localDateSchema,
      spentPaise: totalPaiseSchema,
      flexiblePaise: totalPaiseSchema,
      runningPaise: totalPaiseSchema,
    }),
  ),
});

// The summary maths (summary.ts, cycle.ts) define these shapes as interfaces;
// typecheck fails here if a schema drifts from them.
const _inSync: [
  Equals<z.infer<typeof cycleSchema>, Cycle>,
  Equals<z.infer<typeof cycleProgressSchema>, CycleProgress>,
  Equals<z.infer<typeof limitStatusSchema>, LimitStatus>,
  Equals<z.infer<typeof categorySummarySchema>, CategorySummary>,
  Equals<z.infer<typeof cycleSummarySchema>, CycleSummary>,
] = [true, true, true, true, true];
void _inSync;
