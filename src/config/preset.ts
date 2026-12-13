import type { StyleSpec } from "./types";
import type { BorderType } from "../poster/borders";
import type { Highlight } from "./highlight";

/**
 * A complete poster as plain JSON: the style, the place and every setting that
 * affects the image. Exported for sharing and re-imported to reproduce a poster
 * exactly, and the same shape the gallery will eventually replay.
 */
export interface Preset {
  /** Bumped if the shape ever changes, so old files can be migrated. */
  version: 2;
  app: "map-paper";
  savedAt: string;
  spec: StyleSpec;
  view: { center: [number, number]; zoom: number; bearing: number };
  text: { title: string; subtitle: string; show: boolean; scale: number; coords: boolean; panel?: boolean };
  map: { labels: boolean };
  border: { type: BorderType | null; scale: number };
  effects: { on: boolean; amount: number };
  output: { sizeId: string; dpi: number; notchContour: boolean };
  /** Highlighted areas. Optional so configs saved before highlights still load. */
  highlights?: Highlight[];
  /**
   * The on-screen preview size (CSS px) the camera was framed on. Map zoom is relative
   * to screen pixels, so replaying the config at another size shows a different area;
   * the gallery redraws at this size so a phone poster matches what its maker saw.
   */
  frame?: { width: number; height: number };
}

export interface PresetSource {
  spec: StyleSpec;
  view: { center: [number, number]; zoom: number; bearing: number };
  title: string;
  subtitle: string;
  showText: boolean;
  textPanel: boolean;
  textScale: number;
  showCoords: boolean;
  showLabels: boolean;
  border: BorderType | null;
  borderScale: number;
  fxOn: boolean;
  fxAmount: number;
  sizeId: string;
  dpi: number;
  notchContour: boolean;
  highlights: Highlight[];
}

export function toPreset(s: PresetSource, frame?: { width: number; height: number }): Preset {
  return {
    version: 2,
    app: "map-paper",
    savedAt: new Date().toISOString(),
    spec: s.spec,
    view: { center: s.view.center, zoom: s.view.zoom, bearing: s.view.bearing },
    text: {
      title: s.title,
      subtitle: s.subtitle,
      show: s.showText,
      scale: s.textScale,
      coords: s.showCoords,
      panel: s.textPanel,
    },
    map: { labels: s.showLabels },
    border: { type: s.border, scale: s.borderScale },
    effects: { on: s.fxOn, amount: s.fxAmount },
    output: { sizeId: s.sizeId, dpi: s.dpi, notchContour: s.notchContour },
    ...(s.highlights.length ? { highlights: s.highlights } : {}),
    ...(frame?.width && frame.height ? { frame: { width: frame.width, height: frame.height } } : {}),
  };
}

/** Validates an imported file. Returns a preset or throws with a readable reason. */
export function parsePreset(text: string): Preset {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON");
  }
  const p = raw as Omit<Partial<Preset>, "version" | "output"> & {
    version?: number;
    output?: Partial<Preset["output"]>;
  };
  if (p?.app !== "map-paper") throw new Error("That file is not a map-paper preset");
  if (p.version !== 1 && p.version !== 2) {
    throw new Error(`Unsupported preset version: ${String(p.version)}`);
  }
  if (!p.spec?.colors || !p.spec.roadWidths) throw new Error("The preset is missing its style");
  if (!Array.isArray(p.view?.center) || p.view.center.length !== 2) {
    throw new Error("The preset is missing a valid location");
  }
  const output = p.output
    ? {
        ...p.output,
        notchContour: p.version === 2 && p.output.notchContour === true,
      }
    : undefined;
  return { ...p, version: 2, ...(output ? { output } : {}) } as Preset;
}

export function presetFilename(p: Preset) {
  const slug = (p.text.title || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "map"}-${p.spec.id}.map-paper.json`;
}
