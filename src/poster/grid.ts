import type { StyleSpec } from "../config/types";

/** Grid lines over the map; spacing as % of the poster's shorter side. */
export interface GridLines {
  color: string;
  opacity: number;
  spacing: number;
}

/** A grid any style can show: the style's own look if it has one, else faint lines in its text colour. */
export function activeGrid(s: { spec: StyleSpec; grid: boolean | null; gridScale: number }): GridLines | null {
  if (!(s.grid ?? !!s.spec.grid)) return null;
  const g = s.spec.grid ?? { color: s.spec.colors.text, opacity: 0.18, spacing: 8 };
  return { ...g, spacing: g.spacing * s.gridScale };
}
