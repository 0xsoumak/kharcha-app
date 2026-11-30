import { z } from "zod";
import type { CycleTotal, WeekdayRhythm } from "../insights";
import { localDateSchema, queryIntSchema, totalPaiseSchema, type Equals } from "./common";

/** GET /insights/cycles?cycle=&count= — `count` cycles ending at `cycle`, oldest first. */
export const cycleHistoryQuerySchema = z.object({
  cycle: localDateSchema,
  count: queryIntSchema.min(1).max(12).default(6),
});

export const cycleTotalSchema = z.object({
  start: localDateSchema,
  end: localDateSchema,
  phase: z.enum(["past", "current", "future"]),
  spentPaise: totalPaiseSchema,
  investedPaise: totalPaiseSchema,
  capPaise: totalPaiseSchema.nullable(),
  forecastPaise: totalPaiseSchema.nullable(),
});

/** GET /insights/weekdays?cycle= — the cycle and the two before it. */
export const weekdayRhythmSchema = z.object({
  from: localDateSchema,
  to: localDateSchema,
  days: z.array(
    z.object({
      label: z.string(),
      longLabel: z.string(),
      avgPaise: totalPaiseSchema,
      count: z.int().nonnegative(),
    }),
  ),
});

export type CycleHistoryQuery = z.input<typeof cycleHistoryQuerySchema>;

const _inSync: [
  Equals<z.infer<typeof cycleTotalSchema>, CycleTotal>,
  Equals<z.infer<typeof weekdayRhythmSchema>, WeekdayRhythm>,
] = [true, true];
void _inSync;
