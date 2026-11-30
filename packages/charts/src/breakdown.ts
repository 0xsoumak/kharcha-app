import type { CycleSummary } from "@kharcha/shared";

export interface SpendSlice {
  key: string;
  name: string;
  emoji: string;
  paise: number;
  share: number;
  /** Colour slot by rank (0…n-1), or null for the folded "everything else". */
  slot: number | null;
}

/**
 * Categories by spend, largest first. Keeps up to `max` that are at least
 * `minShare` of the total; the rest fold into one "Everything else" slice.
 */
export function spendSlices(
  s: CycleSummary,
  max = 6,
  minShare = 0.03,
): { slices: SpendSlice[]; total: number } {
  const rows = s.categories
    .filter((c) => c.spentPaise > 0)
    .sort((a, b) => b.spentPaise - a.spentPaise);
  const total = rows.reduce((t, r) => t + r.spentPaise, 0);
  if (!total) return { slices: [], total: 0 };
  const main = rows.filter((r, i) => i < max && r.spentPaise / total >= minShare);
  const rest = rows.slice(main.length);
  const slices: SpendSlice[] = main.map((r, i) => ({
    key: r.category.id,
    name: r.category.name,
    emoji: r.category.emoji,
    paise: r.spentPaise,
    share: r.spentPaise / total,
    slot: i,
  }));
  const restPaise = rest.reduce((t, r) => t + r.spentPaise, 0);
  if (restPaise > 0) {
    const only = rest.length === 1 ? rest[0]! : null;
    slices.push({
      key: "rest",
      name: only ? only.category.name : `Everything else (${rest.length})`,
      emoji: only ? only.category.emoji : "➕",
      paise: restPaise,
      share: restPaise / total,
      slot: null,
    });
  }
  return { slices, total };
}
