import { forwardRef, useState } from "react";

interface CodeInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (value: string) => void;
  length?: number;
  /** Show dots instead of digits (PINs). */
  mask?: boolean;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  autoComplete?: string;
  hideLabel?: boolean;
  /** Increment to replay the "wrong code" shake. */
  shakeKey?: number;
}

/**
 * A single real <input> laid over N visual slots, so paste, autofill
 * (one-time-code), password managers and screen readers all just work.
 */
export const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  {
    id,
    label,
    value,
    onChange,
    onComplete,
    length = 6,
    mask = false,
    invalid,
    describedBy,
    disabled,
    autoComplete,
    hideLabel,
    shakeKey = 0,
  },
  ref,
) {
  const [focused, setFocused] = useState(false);

  return (
    <div>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "label"}>
        {label}
      </label>
      <div className={`relative ${hideLabel ? "" : "mt-3"}`}>
        {/* Only the visual slots re-key to replay the shake — the real input keeps focus. */}
        <div
          key={shakeKey}
          aria-hidden="true"
          className={`grid gap-2 ${invalid && shakeKey ? "animate-[shake_360ms_ease-in-out]" : ""}`}
          style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
        >
          {Array.from({ length }, (_, i) => {
            const ch = value[i];
            const active = focused && i === Math.min(value.length, length - 1);
            return (
              <div
                key={i}
                className={`grid h-16 place-items-center rounded-2xl border-2 bg-bg text-3xl font-extrabold transition-colors sm:h-[4.5rem] ${
                  invalid
                    ? "border-over"
                    : active
                      ? "border-accent"
                      : ch
                        ? "border-ink/60"
                        : "border-edge"
                } ${disabled ? "opacity-50" : ""}`}
              >
                {ch ? (
                  mask ? (
                    <span className="size-3.5 rounded-full bg-ink" />
                  ) : (
                    ch
                  )
                ) : active ? (
                  <span className="h-8 w-0.5 animate-pulse rounded-full bg-accent" />
                ) : null}
              </div>
            );
          })}
        </div>
        <input
          ref={ref}
          id={id}
          type={mask ? "password" : "text"}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={autoComplete ?? (mask ? "off" : "one-time-code")}
          maxLength={length}
          value={value}
          disabled={disabled}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, length);
            onChange(v);
            if (v.length === length) onComplete?.(v);
          }}
          className="absolute inset-0 h-full w-full cursor-text rounded-2xl bg-transparent text-transparent caret-transparent opacity-[0.01] outline-none selection:bg-transparent focus-visible:outline-none"
        />
      </div>
    </div>
  );
});
