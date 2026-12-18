import { create } from "zustand";
import type { EffectsSpec, StyleSpec } from "./config/types";
import { hasEffects, scaleEffects } from "./engine/effects";
import { DEFAULT_SIZE_ID, SIZES } from "./config/sizes";
import { IS_PHONE, onPhoneTurn, phoneSizeId } from "./config/device";
import { MIN_POINTS, newHighlight, type Highlight, type Shape } from "./config/highlight";
import { BORDERS, type BorderType } from "./poster/borders";
import type { GridLines } from "./poster/drawOverlay";
import { PLACES } from "./config/places";
import { parsePreset, type Preset } from "./config/preset";
import defaultPresetJson from "./config/default-preset.json";
import { shiftColor } from "./engine/color";
import { DEFAULT_STYLE_ID, STYLES } from "./styles";

export const UI_THEMES = ["light", "dark", "amoled"] as const;
export type UiTheme = (typeof UI_THEMES)[number];


/** What a click on the map does while the user is adding a highlight. */
export type HighlightTool = "pick" | "draw" | null;

/** Which screen is showing: the poster editor or the shared gallery. */
export type AppView = "build" | "gallery";

export interface ViewState {
  center: [number, number]; // [lng, lat]
  zoom: number;
  bearing: number;
}

type Editable =
  | "title"
  | "subtitle"
  | "showCoords"
  | "showLabels"
  | "border"
  | "borderScale"
  | "grid"
  | "gridScale"
  | "uiTheme"
  | "showText"
  | "textPanel"
  | "textScale"
  | "fxOn"
  | "fxAmount"
  | "sizeId"
  | "dpi";

interface PosterStore {
  view: ViewState;
  /** Incremented to ask the map to jump to `view` (e.g. after a search). */
  jumpToken: number;
  spec: StyleSpec;
  title: string;
  subtitle: string;
  showCoords: boolean;
  /** Draw place names on the map itself. */
  showLabels: boolean;
  /** Border treatment; null follows the style's own default. */
  border: BorderType | null;
  /** Multiplier on the style's border thickness. */
  borderScale: number;
  /** Grid over the map; null follows the style (on if it defines one). */
  grid: boolean | null;
  /** Multiplier on the grid spacing. */
  gridScale: number;
  /** How far the palette was pushed from the style's own, after Surprise me. */
  drift: { percent: number; hue: number } | null;
  /** Chrome around the poster. */
  uiTheme: UiTheme;
  showText: boolean;
  /** Solid band behind the title block, inside the frame. */
  textPanel: boolean;
  textScale: number;
  /** Art renderer on/off and overall strength (0–2). */
  fxOn: boolean;
  fxAmount: number;
  sizeId: string;
  dpi: number;
  /**
   * True once the user has settled on a place (searched, used their location,
   * panned/zoomed the map, loaded a preset, or picked a style). While pinned,
   * changing the style keeps the current view instead of jumping to the style's
   * own default place.
   */
  locationPinned: boolean;
  highlights: Highlight[];
  highlightTool: HighlightTool;
  /** The highlight that Select mode is adding objects to; a new one starts each time the tool is turned on. */
  pickGroup: string | null;
  appView: AppView;
  /** True while the Add to Gallery form is open. */
  submitting: boolean;
  /** Points placed so far while drawing a highlight by hand. */
  draft: [number, number][];
  setView: (v: ViewState, userMoved?: boolean) => void;
  jumpTo: (center: [number, number], zoom?: number) => void;
  setSpec: (spec: StyleSpec) => void;
  setColor: (key: keyof StyleSpec["colors"], value: string | string[]) => void;
  /** Ink colour of a pattern fill (the background follows the layer's colour). */
  /** Title or subtitle typeface. */
  setFont: (key: "title" | "subtitle", value: string) => void;
  setPatternColor: (layer: keyof NonNullable<StyleSpec["patterns"]>, value: string) => void;
  setRoadColor: (cls: string, value: string) => void;
  set: (patch: Partial<Pick<PosterStore, Editable>>) => void;
  /** New style, new place, and a fresh but still harmonious recolour. */
  randomise: () => void;
  /** Restores a poster exported earlier as JSON. */
  applyPreset: (p: Preset) => void;
  setHighlightTool: (tool: HighlightTool) => void;
  addDraftPoint: (p: [number, number]) => void;
  undoDraftPoint: () => void;
  /** Closes the drawn shape into a highlight, if it has enough points. */
  finishDraft: () => void;
  addHighlight: (shapes: Shape[]) => void;
  /** Adds a clicked object to the highlight being grouped in Select mode, or removes it if already there. */
  pickShape: (shape: Shape) => void;
  setAppView: (v: AppView) => void;
  setSubmitting: (v: boolean) => void;
  updateHighlight: (id: string, patch: Partial<Highlight>) => void;
  removeHighlight: (id: string) => void;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const params = new URLSearchParams(location.search);
// A plain visit opens on the bundled preset; any of these URL params asks for a
// specific style or view instead, so existing links keep working.
const URL_KEYS = ["style", "lat", "lng", "zoom", "bearing", "border", "size"];
const DEFAULT_PRESET: Preset | null = URL_KEYS.some((k) => params.has(k))
  ? null
  : parsePreset(JSON.stringify(defaultPresetJson));
const startSpec =
  STYLES.find((s) => s.id === params.get("style")) ??
  STYLES.find((s) => s.id === DEFAULT_STYLE_ID) ??
  STYLES[0];
const startView = startSpec.defaultView;
const num = (k: string, fallback: number) => {
  const v = Number(params.get(k));
  return Number.isFinite(v) && params.has(k) ? v : fallback;
};

/**
 * The store fields a preset sets, shared by Load config and the bundled default.
 * The default stays unpinned, so the first style pick still moves to that style's place.
 */
function presetState(p: Preset, fallback?: { sizeId: string; dpi: number }) {
  return {
    spec: clone(p.spec),
    view: {
      center: [...p.view.center] as [number, number],
      zoom: p.view.zoom,
      bearing: p.view.bearing ?? 0,
    },
    title: p.text.title,
    subtitle: p.text.subtitle,
    showText: p.text.show,
    textPanel: p.text.panel ?? false,
    textScale: p.text.scale,
    showCoords: p.text.coords,
    showLabels: p.map?.labels ?? false,
    border: p.border?.type ?? null,
    borderScale: p.border?.scale ?? 1,
    grid: p.grid?.on ?? null,
    gridScale: p.grid?.scale ?? 1,
    fxOn: p.effects?.on ?? true,
    fxAmount: p.effects?.amount ?? 0.5,
    sizeId: SIZES.find((z) => z.id === p.output?.sizeId)?.id ?? fallback?.sizeId ?? DEFAULT_SIZE_ID,
    dpi: p.output?.dpi ?? fallback?.dpi ?? 300,
    highlights: clone(p.highlights ?? []),
    drift: null,
  };
}

function storedTheme(): UiTheme {
  try {
    const t = localStorage.getItem("ui-theme");
    return (UI_THEMES as readonly string[]).includes(t ?? "") ? (t as UiTheme) : "light";
  } catch {
    return "light";
  }
}

export const usePoster = create<PosterStore>((set) => ({
  // `?lat=&lng=&zoom=` opens a specific view (handy for comparing styles).
  view: {
    center: [num("lng", startView?.center[0] ?? -0.151396), num("lat", startView?.center[1] ?? 51.51153)],
    zoom: num("zoom", startView?.zoom ?? 15),
    bearing: num("bearing", 0),
  },
  jumpToken: 0,
  // `?style=<id>` opens a specific style directly.
  spec: clone(startSpec),
  title: startView?.title ?? "Grosvenor Square",
  subtitle: startView?.subtitle ?? "London, UK",
  showCoords: true,
  showLabels: false,
  border: (BORDERS as readonly string[]).includes(params.get("border") ?? "")
    ? (params.get("border") as BorderType)
    : null,
  borderScale: 1,
  grid: null,
  gridScale: 1,
  drift: null,
  uiTheme: storedTheme(),
  showText: true,
  textPanel: false,
  textScale: 0.6,
  fxOn: true,
  fxAmount: 0.5,
  sizeId: SIZES.find((z) => z.id === params.get("size"))?.id ?? DEFAULT_SIZE_ID,
  dpi: 300,
  // A view opened with explicit ?lat/?lng is already a deliberate place.
  locationPinned: params.has("lat") || params.has("lng"),
  // A user-driven pan/zoom (userMoved) pins the location; programmatic moves don't.
  highlights: [],
  highlightTool: null,
  pickGroup: null,
  // Visitors land on the Gallery; a link naming a style or place still opens that poster in Build.
  appView: ["style", "lat", "lng"].some((k) => params.has(k)) ? "build" : "gallery",
  submitting: false,
  draft: [],
  setHighlightTool: (highlightTool) => set({ highlightTool, draft: [], pickGroup: null }),
  addDraftPoint: (p) => set((s) => ({ draft: [...s.draft, p] })),
  undoDraftPoint: () => set((s) => ({ draft: s.draft.slice(0, -1) })),
  finishDraft: () =>
    set((s) =>
      s.draft.length < MIN_POINTS
        ? {}
        : {
            highlights: [...s.highlights, newHighlight([{ kind: "area", points: s.draft }], s.spec.fonts.subtitle)],
            draft: [],
            highlightTool: null,
          },
    ),
  addHighlight: (shapes) =>
    set((s) => ({
      highlights: [...s.highlights, newHighlight(shapes, s.spec.fonts.subtitle)],
      highlightTool: null,
      draft: [],
    })),
  pickShape: (shape) =>
    set((s) => {
      const group = s.highlights.find((h) => h.id === s.pickGroup);
      if (!group) {
        const h = newHighlight([shape], s.spec.fonts.subtitle);
        return { highlights: [...s.highlights, h], pickGroup: h.id };
      }
      // Clicking an object already in the group takes it back out.
      const key = JSON.stringify(shape.points);
      const has = group.shapes.some((x) => JSON.stringify(x.points) === key);
      const shapes = has ? group.shapes.filter((x) => JSON.stringify(x.points) !== key) : [...group.shapes, shape];
      if (!shapes.length) return { highlights: s.highlights.filter((h) => h.id !== group.id), pickGroup: null };
      return { highlights: s.highlights.map((h) => (h.id === group.id ? { ...h, shapes } : h)) };
    }),
  updateHighlight: (id, patch) =>
    set((s) => ({ highlights: s.highlights.map((h) => (h.id === id ? { ...h, ...patch } : h)) })),
  setAppView: (appView) => set({ appView, highlightTool: null, draft: [], pickGroup: null }),
  setSubmitting: (submitting) => set(submitting ? { submitting, appView: "gallery" } : { submitting }),
  removeHighlight: (id) => set((s) => ({ highlights: s.highlights.filter((h) => h.id !== id) })),
  setView: (view, userMoved) => set(userMoved ? { view, locationPinned: true } : { view }),
  jumpTo: (center, zoom) =>
    set((s) => ({
      view: { ...s.view, center, zoom: zoom ?? s.view.zoom },
      jumpToken: s.jumpToken + 1,
      locationPinned: true,
    })),
  // Picking a style moves to the place it was designed around only while the
  // location is unpinned (i.e. the first pick on a fresh, untouched app). After
  // that the style changes but the current place stays put.
  setSpec: (spec) =>
    set((s) => {
      const v = spec.defaultView;
      if (!v || s.locationPinned) return { spec: clone(spec), drift: null };
      return {
        spec: clone(spec),
        view: { ...s.view, center: [...v.center] as [number, number], zoom: v.zoom },
        jumpToken: s.jumpToken + 1,
        title: v.title,
        subtitle: v.subtitle,
        drift: null,
        locationPinned: true,
      };
    }),
  setColor: (key, value) =>
    set((s) => ({ spec: { ...s.spec, colors: { ...s.spec.colors, [key]: value } } })),
  setFont: (key, value) =>
    set((s) => ({ spec: { ...s.spec, fonts: { ...s.spec.fonts, [key]: value } } })),
  setPatternColor: (layer, value) =>
    set((s) => ({
      spec: {
        ...s.spec,
        patterns: { ...s.spec.patterns, [layer]: { ...s.spec.patterns![layer]!, color: value } },
      },
    })),
  setRoadColor: (cls, value) =>
    set((s) => ({ spec: { ...s.spec, roadColors: { ...s.spec.roadColors, [cls]: value } } })),
  set: (patch) => {
    if (patch.uiTheme) {
      try {
        localStorage.setItem("ui-theme", patch.uiTheme);
      } catch {
        // Private windows can refuse storage; the theme still applies for this visit.
      }
    }
    set(patch);
  },
  applyPreset: (p) =>
    set((s) => ({ ...presetState(p, s), jumpToken: s.jumpToken + 1, locationPinned: true })),
  ...(DEFAULT_PRESET ? presetState(DEFAULT_PRESET) : {}),
  // On a phone the natural thing to make is a wallpaper for that phone, or a
  // 1080p widescreen when it is held sideways.
  ...(IS_PHONE && !params.has("size") ? { sizeId: phoneSizeId() } : {}),
  randomise: () =>
    set((s) => {
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
      const spec = clone(pick(STYLES));
      const place = pick(PLACES);
      // Rotate the whole palette by one hue angle and nudge its chroma. Shifting
      // every colour together keeps the style's own contrast, so the result still
      // looks composed rather than random.
      const shift = {
        rotate: Math.random() * 360,
        chroma: 0.75 + Math.random() * 0.7,
        lighten: (Math.random() - 0.5) * 0.06,
      };
      const recolor = (hex: string) => shiftColor(hex, shift);
      const colors = Object.fromEntries(
        Object.entries(spec.colors).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.map(recolor) : recolor(v as string),
        ]),
      ) as typeof spec.colors;
      spec.colors = colors;
      if (spec.roadColors) {
        spec.roadColors = Object.fromEntries(
          Object.entries(spec.roadColors).map(([k, v]) => [k, recolor(v as string)]),
        );
      }
      if (spec.patterns) {
        spec.patterns = Object.fromEntries(
          Object.entries(spec.patterns).map(([k, p]) => [k, { ...p!, color: recolor(p!.color) }]),
        );
      }
      if (spec.roadGlow) spec.roadGlow = { ...spec.roadGlow, color: recolor(spec.roadGlow.color) };
      if (spec.grid) spec.grid = { ...spec.grid, color: recolor(spec.grid.color) };
      if (spec.effects?.paperColor) {
        spec.effects = { ...spec.effects, paperColor: recolor(spec.effects.paperColor) };
      }
      // A readable measure of the recolour: how far round the hue wheel it went,
      // plus how much the chroma changed.
      const hueTravel = Math.min(shift.rotate, 360 - shift.rotate) / 180;
      const chromaTravel = Math.abs(shift.chroma - 1) / 0.7;
      const percent = Math.round(Math.min(100, (hueTravel * 0.75 + chromaTravel * 0.25) * 100));
      return {
        spec,
        view: { ...s.view, center: [...place.center] as [number, number], zoom: place.zoom },
        jumpToken: s.jumpToken + 1,
        title: place.title,
        subtitle: place.subtitle,
        border: pick(BORDERS),
        drift: { percent, hue: Math.round(shift.rotate) },
        locationPinned: true,
      };
    }),
}));

// Turning the phone swaps between its two default sizes, but never overrides a
// size the user picked themselves.
if (IS_PHONE) {
  onPhoneTurn((sizeId) => {
    const s = usePoster.getState();
    if (s.sizeId === "phone" || s.sizeId === "desktop-1080p") s.set({ sizeId });
  });
}

if (import.meta.env.DEV) (window as unknown as { __store: unknown }).__store = usePoster;

export function formatCoords([lng, lat]: [number, number]) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

/** The effects to render right now, or null when the art renderer is off or unused. */
export function activeEffects(s: { spec: StyleSpec; fxOn: boolean; fxAmount: number }): EffectsSpec | null {
  if (!s.fxOn || !hasEffects(s.spec.effects)) return null;
  return scaleEffects(s.spec.effects, s.fxAmount);
}

/** The border to draw: the user's choice, else the style's default, else plain. */
export function activeBorder(s: { spec: StyleSpec; border: BorderType | null }): BorderType {
  return s.border ?? s.spec.border ?? "plain";
}

/** A grid any style can show: the style's own look if it has one, else faint lines in its text colour. */
export function activeGrid(s: { spec: StyleSpec; grid: boolean | null; gridScale: number }): GridLines | null {
  if (!(s.grid ?? !!s.spec.grid)) return null;
  const g = s.spec.grid ?? { color: s.spec.colors.text, opacity: 0.18, spacing: 8 };
  return { ...g, spacing: g.spacing * s.gridScale };
}
