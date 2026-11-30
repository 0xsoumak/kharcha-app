import type { LimitStatus } from "@kharcha/shared";
import { motion, useReducedMotion } from "motion/react";

/**
 * Two marker shapes, never the same look:
 *  - pace  = solid pill   (where a steady pace would be today)
 *  - limit = hollow notch (a budget or cap), cut into the bar by the surface fill
 */
export const PACE_MARK = "w-1 rounded-full bg-ink";
export const LIMIT_MARK = "w-2.5 rounded-full border-2 border-ink bg-surface";

const FILL: Record<LimitStatus, string> = {
  none: "bg-ink",
  ok: "bg-accent",
  near: "bg-near",
  over: "bg-over",
};

interface MeterProps {
  /** Used share, 0+ (values above 1 are clamped visually). */
  ratio: number;
  status: LimitStatus;
  /** Optional marker (0–1), e.g. today's steady pace. */
  marker?: number;
  markerLabel?: string;
  size?: "lg" | "sm";
  /** Accessible name, e.g. "Food & dining: ₹7,200 of ₹9,000". */
  label: string;
  /** Fill from zero on mount. Use for the one headline bar only — not lists. */
  animate?: boolean;
  /**
   * What the full track represents, as a multiple of the limit (≥ 1). Above 1,
   * the limit becomes a marker line inside the track and overspend shows past it.
   * Lists pass one shared value so every limit line sits in the same column.
   */
  scale?: number;
}

/** Shared track length for a list of budget bars: the worst overspend, capped at 2× the limit. */
export function meterScale(ratios: (number | null)[]): number {
  return Math.min(2, Math.max(1, ...ratios.map((r) => r ?? 0)));
}

/** One-line key for the budget marker, shown above lists that have one. */
export function BudgetLineKey() {
  return (
    <p className="mt-1 flex items-center gap-2 text-sm text-muted">
      <span aria-hidden="true" className={`inline-block h-4 ${LIMIT_MARK}`} />
      Budget. Bars past it are over.
    </p>
  );
}

/** Budget bar. Status is never conveyed by colour alone (callers add text + icon). */
export function Meter({
  ratio,
  status,
  marker,
  markerLabel,
  size = "sm",
  label,
  animate = false,
  scale = 1,
}: MeterProps) {
  const reduce = useReducedMotion();
  const span = Math.max(1, scale);
  const pct = (Math.max(0, Math.min(span, ratio)) / span) * 100;
  const limitAt = span > 1 ? 100 / span : null;
  const h = size === "lg" ? "h-4" : "h-2.5";

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuetext={`${Math.round(ratio * 100)}% used`}
      className={`relative w-full ${h}`}
    >
      <div className="absolute inset-0 overflow-hidden rounded-full bg-raised">
        {animate && !reduce ? (
          <motion.div
            className={`h-full rounded-full ${FILL[status]}`}
            initial={{ width: "0%" }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
        ) : (
          <div className={`h-full rounded-full ${FILL[status]}`} style={{ width: `${pct}%` }} />
        )}
      </div>
      {limitAt != null && (
        <div
          aria-hidden="true"
          title="Budget"
          className={`absolute -top-1.5 -bottom-1.5 -translate-x-1/2 ${LIMIT_MARK}`}
          style={{ left: `${limitAt}%` }}
        />
      )}
      {marker != null && (
        <div
          aria-hidden="true"
          title={markerLabel}
          className={`absolute -top-1.5 -bottom-1.5 -translate-x-1/2 ring-4 ring-surface ${PACE_MARK}`}
          style={{ left: `${(Math.max(0, Math.min(1, marker)) / span) * 100}%` }}
        />
      )}
    </div>
  );
}
