import { Icon } from "./Icon";

/** A query that failed to load: what's missing, and a way to try again. */
export function LoadError({
  title,
  onRetry,
  compact = false,
}: {
  title: string;
  onRetry: () => void;
  /** Smaller, for a card inside a screen (a chart) rather than the whole screen. */
  compact?: boolean;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-4 rounded-[2rem] bg-surface ${compact ? "p-6" : "p-8"}`}
    >
      <p
        className={`flex items-center gap-2 font-bold text-over ${compact ? "text-lg" : "text-xl"}`}
      >
        <Icon name="alert" size={compact ? 20 : 24} />
        {title}
      </p>
      {!compact && <p className="text-muted">Check your connection and try again.</p>}
      <button
        type="button"
        onClick={onRetry}
        className="press h-12 rounded-2xl bg-accent px-6 font-bold text-on-accent"
      >
        Try again
      </button>
    </div>
  );
}
