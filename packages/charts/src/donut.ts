import { arc, pie, type PieArcDatum } from "d3-shape";

export interface DonutOptions {
  /** Ring centre-line radius. */
  radius: number;
  thickness: number;
  /** Constant-width gap between slices, px. */
  gap: number;
  cornerRadius: number;
  /** Extra thickness on each side for the focused slice. */
  grow: number;
}

/**
 * Ring slices in input order, clockwise from 12 o'clock. Paths are centred on
 * (0, 0) — translate the group to the ring's centre.
 */
export function donutLayout(values: number[], o: DonutOptions) {
  const slices = pie<number>()
    .sort(null)
    .value((v) => v)(values);
  const multi = values.length > 1;
  const shape = (grow: number) =>
    arc<PieArcDatum<number>>()
      .innerRadius(o.radius - o.thickness / 2 - grow)
      .outerRadius(o.radius + o.thickness / 2 + grow)
      .cornerRadius(multi ? o.cornerRadius : 0)
      // padRadius × padAngle = a gap of constant pixel width at every radius.
      .padRadius(o.radius)
      .padAngle(multi ? o.gap / o.radius : 0);
  const rest = shape(0);
  const focused = shape(o.grow);
  return slices.map((s) => ({ path: rest(s) ?? "", focusedPath: focused(s) ?? "" }));
}
