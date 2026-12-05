/**
 * A highlighted feature on the poster, such as someone's shop, street or park: one or
 * more shapes tinted in its own colour, with an optional label. Points are
 * [lng, lat]; an area's ring is open (the first point is not repeated at the end).
 */
export interface Shape {
  kind: "area" | "line";
  points: [number, number][];
}

export interface Highlight {
  id: string;
  shapes: Shape[];
  color: string;
  /** Fill opacity for areas, 0–1. Outlines and lines stay strong enough to read. */
  opacity: number;
  label: string;
  font: string;
  /** Label size as a percentage of the poster's shorter side. */
  size: number;
  textColor: string;
  placement: LabelPlacement;
  /**
   * Where the label's centre sits relative to the shape's centre, in % of the poster's
   * shorter side, so dragging it holds on export. Set by dragging the label.
   */
  offset: [number, number];
  leader: LeaderStyle;
  labelStyle: LabelStyle;
  /**
   * Joins the areas into one shape, filled once and outlined only around the outside.
   * Optional so older configs load; anything but false merges.
   */
  merge?: boolean;
}

export const LABEL_PLACEMENTS = ["free", "callout"] as const;
export type LabelPlacement = (typeof LABEL_PLACEMENTS)[number];

export const PLACEMENT_LABELS: Record<LabelPlacement, string> = {
  free: "Freeform",
  callout: "Callout",
};

/** A callout points back at its shape with a leader line; freeform text stands alone. */
export const isCallout = (p: LabelPlacement) => p === "callout";

/** Where a new callout's label starts, up and right of the shape. */
export const CALLOUT_OFFSET: [number, number] = [10, -8];

export const LEADER_STYLES = ["straight", "elbow", "curve"] as const;
export type LeaderStyle = (typeof LEADER_STYLES)[number];

export const LEADER_LABELS: Record<LeaderStyle, string> = {
  straight: "Straight line",
  elbow: "Elbow",
  curve: "Curve",
};

export const LABEL_STYLES = ["plain", "badge", "bubble", "halo", "shadow"] as const;
export type LabelStyle = (typeof LABEL_STYLES)[number];

export const LABEL_STYLE_LABELS: Record<LabelStyle, string> = {
  badge: "Filled badge",
  bubble: "Speech bubble",
  halo: "Outlined text",
  shadow: "Text with shadow",
  plain: "Plain text",
};

/**
 * Looks whose text sits on the highlight colour or a shadow use the label text
 * colour; the rest draw their text in the highlight colour itself.
 */
export const usesTextColor = (s: LabelStyle) => s === "badge" || s === "bubble" || s === "halo" || s === "shadow";

/** Smallest number of points that makes an area. */
export const MIN_POINTS = 3;

export const DEFAULT_HIGHLIGHT_COLOR = "#80ff00";

export function newHighlight(shapes: Shape[], font: string): Highlight {
  return {
    id: Math.random().toString(36).slice(2, 10),
    shapes,
    color: DEFAULT_HIGHLIGHT_COLOR,
    opacity: 0.45,
    label: "",
    font,
    size: 2.4,
    textColor: "#ffffff",
    placement: "free",
    offset: [0, 0],
    leader: "straight",
    labelStyle: "plain",
  };
}

/** Every point of every shape, for centring and sizing a label. */
export const allPoints = (h: Highlight) => h.shapes.flatMap((s) => s.points);
