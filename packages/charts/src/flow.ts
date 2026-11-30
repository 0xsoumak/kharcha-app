import type { CategorySummary, CycleSummary } from "@kharcha/shared";
import {
  sankey,
  sankeyLeft,
  sankeyLinkHorizontal,
  type SankeyLink,
  type SankeyNode,
} from "d3-sankey";

/**
 * Money-flow (sankey) layout: Income (+ From savings) → Fixed / Everyday /
 * Kept → categories. d3-sankey places nodes and links; we then nudge nodes
 * apart so every label has room, and let d3 re-route the links.
 */

export type FlowBucket = "fixed" | "everyday" | "invested" | "kept";
export type FlowKind = "income" | "savings" | FlowBucket | "leaf";

export interface FlowNodeDatum {
  id: string;
  kind: FlowKind;
  name: string;
  emoji?: string;
  paise: number;
  /** For leaves: the bucket they belong to. */
  bucket?: FlowBucket;
}

interface FlowLinkDatum {
  source: string;
  target: string;
  value: number;
}

export interface FlowNode extends FlowNodeDatum {
  col: 0 | 1 | 2;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface FlowLink {
  key: string;
  source: string;
  target: string;
  /** The bucket this money ends up in. */
  bucket: FlowBucket;
  path: string;
  width: number;
}

export interface FlowOptions {
  width: number;
  /** Space reserved right of the last column for labels. */
  labelGutter: number;
  nodeWidth: number;
  nodePadding: number;
  /** Height the income bar should roughly get. */
  plotHeight: number;
  /** Minimum vertical room per label, middle and right columns. */
  midLabel: number;
  leafLabel: number;
  maxLeaves?: number;
  minShare?: number;
}

export interface FlowLayout {
  nodes: FlowNode[];
  links: FlowLink[];
  height: number;
  income: number;
  spent: number;
  invested: number;
  kept: number;
  shortfall: number;
  /** Denominator for "% of" labels: income, or the total when there's none. */
  base: number;
}

const BUCKET_NAME: Record<FlowBucket, string> = {
  fixed: "Fixed costs",
  everyday: "Everyday",
  invested: "Invested",
  kept: "Kept",
};

function leaves(
  bucket: FlowBucket,
  cats: CategorySummary[],
  uncategorised: number,
  spent: number,
  max: number,
  minShare: number,
): FlowNodeDatum[] {
  const sorted = cats.filter((c) => c.spentPaise > 0).sort((a, b) => b.spentPaise - a.spentPaise);
  const keep = sorted.filter((c, i) => i < max && c.spentPaise / spent >= minShare);
  const rest = sorted.slice(keep.length);
  const out: FlowNodeDatum[] = keep.map((c) => ({
    id: c.category.id,
    kind: "leaf",
    bucket,
    name: c.category.name,
    emoji: c.category.emoji,
    paise: c.spentPaise,
  }));
  const extra = Math.max(0, uncategorised);
  const restPaise = rest.reduce((t, c) => t + c.spentPaise, 0) + extra;
  if (restPaise > 0) {
    const count = rest.length + (extra > 0 ? 1 : 0);
    const only = count === 1 ? rest[0] : undefined;
    out.push({
      id: `${bucket}-rest`,
      kind: "leaf",
      bucket,
      name: only ? only.category.name : rest.length === 0 ? "Uncategorised" : `${count} more`,
      emoji: only ? only.category.emoji : rest.length === 0 ? "❔" : "➕",
      paise: restPaise,
    });
  }
  return out;
}

export function flowLayout(s: CycleSummary, o: FlowOptions): FlowLayout | null {
  const max = o.maxLeaves ?? 4;
  const minShare = o.minShare ?? 0.03;
  const income = Math.max(0, s.incomePaise);
  const spent = Math.max(0, s.spentPaise);
  const invested = Math.max(0, s.investedPaise);
  const outgo = spent + invested;
  const total = Math.max(income, outgo);
  if (total <= 0 || o.width <= 0) return null;

  const fixedCats = s.categories.filter((c) => c.category.nature === "fixed");
  const flexCats = s.categories.filter((c) => c.category.nature !== "fixed");
  const fixed = fixedCats.reduce((t, c) => t + Math.max(0, c.spentPaise), 0);
  const everyday = Math.max(0, spent - fixed);
  const flexCategorised = flexCats.reduce((t, c) => t + Math.max(0, c.spentPaise), 0);
  const kept = Math.max(0, income - outgo);
  const shortfall = Math.max(0, outgo - income);
  // "Where" for investments, folded the same way as spending categories.
  const investLeaves: FlowNodeDatum[] = (() => {
    const shown = s.investments.filter(
      (x, i) => i < max && x.paise / Math.max(1, invested) >= minShare,
    );
    const restPaise = invested - shown.reduce((t, x) => t + x.paise, 0);
    const restCount = s.investments.length - shown.length;
    const out: FlowNodeDatum[] = shown.map((x) => ({
      id: x.category.id,
      kind: "leaf",
      bucket: "invested",
      name: x.category.name,
      emoji: x.category.emoji,
      paise: x.paise,
    }));
    if (restPaise > 0)
      out.push({
        id: "invested-rest",
        kind: "leaf",
        bucket: "invested",
        name:
          restCount === 0
            ? "Uncategorised"
            : restCount === 1
              ? s.investments[shown.length]!.category.name
              : `${restCount} more`,
        emoji:
          restCount === 0
            ? "❔"
            : restCount === 1
              ? s.investments[shown.length]!.category.emoji
              : "➕",
        paise: restPaise,
      });
    return out;
  })();

  // ---- graph ----
  const nodes: FlowNodeDatum[] = [];
  const links: FlowLinkDatum[] = [];
  if (income > 0) nodes.push({ id: "income", kind: "income", name: "Income", paise: income });
  if (shortfall > 0)
    nodes.push({ id: "savings", kind: "savings", name: "From savings", paise: shortfall });

  const buckets: [FlowBucket, number, FlowNodeDatum[]][] = [
    ["fixed", fixed, leaves("fixed", fixedCats, 0, spent, max, minShare)],
    [
      "everyday",
      everyday,
      leaves("everyday", flexCats, everyday - flexCategorised, spent, max, minShare),
    ],
    ["invested", invested, investLeaves],
    ["kept", kept, []],
  ];
  // Income pays for buckets in order; whatever it can't cover comes from savings.
  let incomeLeft = income;
  for (const [id, paise] of buckets) {
    if (paise <= 0) continue;
    nodes.push({ id, kind: id, name: BUCKET_NAME[id], paise });
    const fromIncome = Math.min(incomeLeft, paise);
    incomeLeft -= fromIncome;
    if (fromIncome > 0) links.push({ source: "income", target: id, value: fromIncome });
    if (paise - fromIncome > 0)
      links.push({ source: "savings", target: id, value: paise - fromIncome });
  }
  for (const [id, paise, kids] of buckets) {
    if (paise <= 0) continue;
    for (const leaf of kids) {
      nodes.push(leaf);
      links.push({ source: id, target: leaf.id, value: leaf.paise });
    }
  }

  // ---- layout ----
  const rightCount = nodes.filter((n) => n.kind === "leaf").length;
  const extentH = o.plotHeight + o.nodePadding * Math.max(0, rightCount - 1);
  const generator = sankey<FlowNodeDatum, FlowLinkDatum>()
    .nodeId((d) => d.id)
    .nodeAlign(sankeyLeft) // Kept stays in the middle column
    .nodeWidth(o.nodeWidth)
    .nodePadding(o.nodePadding)
    .nodeSort(null) // keep our order: no crossings, predictable reading order
    .linkSort(null)
    .extent([
      [0, 0],
      [o.width - o.labelGutter, extentH],
    ]);
  const graph = generator({
    nodes: nodes.map((n) => ({ ...n })),
    links: links.map((l) => ({ ...l })),
  });
  const laid = graph.nodes as SankeyNode<FlowNodeDatum, FlowLinkDatum>[];

  // Give labels room: push nodes down so they never overlap, then re-route links.
  const spread = (depth: number, slot: number, anchor: "top" | "center") => {
    const col = laid.filter((n) => n.depth === depth).sort((a, b) => a.y0! - b.y0!);
    for (let i = 1; i < col.length; i++) {
      const prev = col[i - 1]!;
      const n = col[i]!;
      const need =
        anchor === "top"
          ? prev.y0! + Math.max(prev.y1! - prev.y0! + o.nodePadding, slot) - n.y0!
          : (prev.y0! + prev.y1!) / 2 + slot - (n.y0! + n.y1!) / 2;
      if (need > 0) {
        n.y0! += need;
        n.y1! += need;
      }
    }
  };
  spread(1, o.midLabel, "top");
  spread(2, o.leafLabel, "center");
  // Lift everything so the top-most label isn't clipped.
  const minTop = Math.min(...laid.map((n) => n.y0!));
  if (minTop > 0) {
    for (const n of laid) {
      n.y0! -= minTop;
      n.y1! -= minTop;
    }
  }
  generator.update(graph);

  const bucketOf = new Map<string, FlowBucket>();
  for (const n of laid) if (n.kind === "leaf") bucketOf.set(n.id, n.bucket!);
  const linkPath = sankeyLinkHorizontal<FlowNodeDatum, FlowLinkDatum>();

  const outNodes: FlowNode[] = laid.map((n) => ({
    id: n.id,
    kind: n.kind,
    name: n.name,
    emoji: n.emoji,
    paise: n.paise,
    bucket: n.bucket,
    col: Math.min(2, n.depth ?? 0) as 0 | 1 | 2,
    x0: n.x0!,
    x1: n.x1!,
    y0: n.y0!,
    y1: n.y1!,
  }));
  const outLinks: FlowLink[] = (graph.links as SankeyLink<FlowNodeDatum, FlowLinkDatum>[]).map(
    (l) => {
      const src = (l.source as FlowNodeDatum).id;
      const tgt = (l.target as FlowNodeDatum).id;
      return {
        key: `${src}>${tgt}`,
        source: src,
        target: tgt,
        bucket: bucketOf.get(tgt) ?? (tgt as FlowBucket),
        path: linkPath(l) ?? "",
        width: Math.max(1, l.width ?? 1),
      };
    },
  );

  const labelBottom = (n: FlowNode) =>
    n.col === 2 ? (n.y0 + n.y1) / 2 + o.leafLabel / 2 : n.y0 + o.midLabel;
  const bottom = Math.max(...outNodes.map((n) => Math.max(n.y1, labelBottom(n))));
  return {
    nodes: outNodes,
    links: outLinks,
    height: Math.ceil(bottom) + 4,
    income,
    spent,
    invested,
    kept,
    shortfall,
    base: income > 0 ? income : total,
  };
}
