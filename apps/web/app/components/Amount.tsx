import { formatPaise, type FormatMoneyOptions } from "@kharcha/shared";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { usePrefs } from "../lib/prefs";

interface AmountProps extends FormatMoneyOptions {
  paise: number;
  /** Animate from the previous value (and from 0 on first mount). */
  countUp?: boolean;
  className?: string;
}

/**
 * Money, formatted for India. Respects the hide-amounts toggle and announces
 * the final value to screen readers even while the visible digits animate.
 */
export function Amount({ paise, countUp = false, className, ...fmt }: AmountProps) {
  const { hideAmounts } = usePrefs();
  const shown = useCountUp(paise, countUp && !hideAmounts);

  if (hideAmounts) {
    return (
      <span className={className}>
        <span aria-hidden="true">₹ ••••</span>
        <span className="sr-only">Amount hidden</span>
      </span>
    );
  }

  const finalText = formatPaise(paise, fmt);
  if (!countUp) return <span className={`tabular ${className ?? ""}`}>{finalText}</span>;

  return (
    <span className={`tabular ${className ?? ""}`}>
      <span aria-hidden="true">{formatPaise(shown, { ...fmt, round: fmt.round ?? true })}</span>
      <span className="sr-only">{finalText}</span>
    </span>
  );
}

function useCountUp(target: number, enabled: boolean): number {
  const reduce = useReducedMotion();
  const from = useRef(0);
  const [value, setValue] = useState(enabled && !reduce ? 0 : target);

  const animated = enabled && !reduce;

  useEffect(() => {
    if (!animated) {
      from.current = target;
      return;
    }
    const controls = animate(from.current, target, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setValue(Math.round(v)),
    });
    from.current = target;
    return () => controls.stop();
  }, [target, animated]);

  return animated ? value : target;
}
