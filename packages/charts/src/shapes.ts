// Small shape helpers d3 doesn't ship.

/** Column with rounded top corners and a square base (anchored to the baseline). */
export function columnPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0 || w <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export interface Margin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
