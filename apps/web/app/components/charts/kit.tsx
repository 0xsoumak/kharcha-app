// Shared chart pieces. Charts are hand-built SVG so they match the Kharcha
// look exactly and cost almost nothing in bundle size.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

/* ---------- sizing ---------- */

/** Tracks an element's content width (0 until measured). */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/* Scales, shapes and layouts live in @kharcha/charts (d3, shared with Android). */

/* ---------- cursor: pointer + keyboard ---------- */

/**
 * One cursor index shared by hover and keyboard. The chart container is a
 * single tab stop; ←/→ step through points, Home/End jump, Esc clears.
 */
export function useChartCursor(
  count: number,
  indexAt: ((x: number) => number) | null,
  defaultIndex = count - 1,
  /** For grids: ↑/↓ move by this many. */
  rowSize?: number,
) {
  const [index, setIndex] = useState<number | null>(null);
  const clamp = useCallback((i: number) => Math.max(0, Math.min(count - 1, i)), [count]);

  const containerProps = {
    tabIndex: 0,
    onPointerMove: indexAt
      ? (e: PointerEvent<HTMLElement>) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setIndex(clamp(indexAt(e.clientX - rect.left)));
        }
      : undefined,
    // Touch fires pointerleave on finger-up; keep the tapped item selected (blur clears it).
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch") setIndex(null);
    },
    onFocus: () => setIndex((i) => i ?? clamp(defaultIndex)),
    onBlur: () => setIndex(null),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const map: Record<string, (i: number) => number> = {
        ArrowLeft: (i) => i - 1,
        ArrowRight: (i) => i + 1,
        Home: () => 0,
        End: () => count - 1,
        ...(rowSize
          ? { ArrowUp: (i: number) => i - rowSize, ArrowDown: (i: number) => i + rowSize }
          : {}),
      };
      if (e.key === "Escape") return setIndex(null);
      const step = map[e.key];
      if (!step) return;
      e.preventDefault();
      setIndex((i) => clamp(step(i ?? defaultIndex)));
    },
  };

  return { index, setIndex, containerProps };
}

/* ---------- chrome ---------- */

export function ChartCard({
  id,
  title,
  subtitle,
  legend,
  table,
  children,
  style,
}: {
  id: string;
  title: string;
  subtitle?: ReactNode;
  legend?: ReactNode;
  table: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <section
      style={style}
      aria-labelledby={`${id}-h`}
      className="flex flex-col rounded-[2rem] bg-surface p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id={`${id}-h`} className="text-2xl font-extrabold tracking-tight">
            {title}
          </h2>
          {subtitle && <div className="mt-1 text-muted">{subtitle}</div>}
        </div>
        {legend && (
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {legend}
          </ul>
        )}
      </div>
      <div className="mt-5">{children}</div>
      <details className="group mt-4">
        <summary className="press -ml-2 flex h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-xl px-2 font-mono text-xs font-semibold tracking-wider text-muted uppercase hover:text-ink [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="transition-transform group-open:rotate-90">
            ›
          </span>
          View as table
        </summary>
        <div className="mt-2 max-h-80 overflow-auto rounded-2xl bg-bg">{table}</div>
      </details>
    </section>
  );
}

export function LegendLine({
  label,
  dashed,
  muted,
}: {
  label: string;
  dashed?: boolean;
  muted?: boolean;
}) {
  return (
    <li className="flex items-center gap-2">
      <svg width="20" height="8" aria-hidden="true">
        <line
          x1="1"
          y1="4"
          x2="19"
          y2="4"
          strokeWidth={muted ? 2 : 3}
          strokeLinecap="round"
          strokeDasharray={dashed ? "3 4" : undefined}
          style={{ stroke: muted ? "var(--k-muted)" : "var(--k-accent)" }}
        />
      </svg>
      {label}
    </li>
  );
}

export function LegendDot({ label, hollow }: { label: string; hollow?: boolean }) {
  return (
    <li className="flex items-center gap-2">
      <svg width="12" height="12" aria-hidden="true">
        <circle
          cx="6"
          cy="6"
          r="4"
          strokeWidth="2"
          style={{
            stroke: "var(--k-accent)",
            fill: hollow ? "var(--k-surface)" : "var(--k-accent)",
          }}
        />
      </svg>
      {label}
    </li>
  );
}

/** Tooltip anchored at `x` px inside the plot; flips left near the right edge. Announced politely. */
export function ChartTooltip({
  x,
  width,
  children,
}: {
  x: number | null;
  width: number;
  children?: ReactNode;
}) {
  const visible = x != null && children != null;
  const flip = x != null && x > width - 180;
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-0">
      {visible && (
        <div
          className="absolute top-0 z-10 min-w-36 rounded-2xl bg-ink px-4 py-3 text-bg shadow-2xl"
          style={flip ? { right: width - x + 12 } : { left: x + 12 }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function TooltipRow({ value, label }: { value: ReactNode; label: string }) {
  return (
    <p className="flex flex-col">
      <span className="text-lg leading-tight font-extrabold">{value}</span>
      <span className="font-mono text-[0.75rem] font-semibold tracking-wider uppercase opacity-70">
        {label}
      </span>
    </p>
  );
}

export const tableClass =
  "w-full text-left text-sm [&_td]:px-4 [&_td]:py-2 [&_th]:px-4 [&_th]:py-2 [&_th]:font-mono [&_th]:text-xs [&_th]:font-semibold [&_th]:tracking-wider [&_th]:text-muted [&_th]:uppercase [&_thead]:sticky [&_thead]:top-0 [&_thead]:bg-bg [&_tr]:border-b [&_tr]:border-line tabular";
