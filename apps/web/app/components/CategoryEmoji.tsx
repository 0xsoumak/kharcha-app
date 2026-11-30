const SIZES = {
  sm: "size-9 rounded-xl text-lg",
  md: "size-11 rounded-2xl text-2xl",
  lg: "size-16 rounded-[1.25rem] text-4xl",
} as const;

/** Emoji in a tile. Decorative: the category name is always rendered next to it. */
export function CategoryEmoji({
  emoji,
  size = "md",
}: {
  emoji?: string;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center bg-raised leading-none ${SIZES[size]}`}
    >
      {emoji ?? "↔️"}
    </span>
  );
}
