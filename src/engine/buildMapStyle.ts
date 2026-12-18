import { union } from "polygon-clipping";
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { LabelSpec, PatternLayer, PatternSpec, RoadClass, StyleSpec } from "../config/types";
import type { Highlight } from "../config/highlight";
import { makePattern, parsePatternId, patternId } from "./patterns";

// OpenFreeMap serves OpenMapTiles-schema vector tiles for the whole planet, no API key.
const TILES_URL = "https://tiles.openfreemap.org/planet";
const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const SRC = "omt";

// Drawn bottom to top, so bigger roads sit on top of smaller ones.
const ROAD_CLASSES: RoadClass[] = [
  "path",
  "service",
  "minor",
  "tertiary",
  "secondary",
  "primary",
  "trunk",
  "motorway",
];

/** Width expression: per-class base width at z16, doubling with every zoom level. */
function roadWidth(spec: StyleSpec, factor = 1): ExpressionSpecification {
  const byClass = [
    "match",
    ["get", "class"],
    ...ROAD_CLASSES.flatMap((c) => [c, spec.roadWidths[c] * factor]),
    "track",
    spec.roadWidths.path * factor,
    spec.roadWidths.minor * factor,
  ] as unknown as ExpressionSpecification;
  return [
    "interpolate",
    ["exponential", 2],
    ["zoom"],
    10,
    ["*", byClass, 1 / 64],
    16,
    byClass,
    20,
    ["*", byClass, 16],
  ];
}

function roadColor(spec: StyleSpec): ExpressionSpecification | string {
  const entries = Object.entries(spec.roadColors ?? {});
  if (!entries.length) return spec.colors.road;
  return [
    "match",
    ["get", "class"],
    ...entries.flat(),
    spec.colors.road,
  ] as unknown as ExpressionSpecification;
}

const roadFilter: ExpressionSpecification = [
  "all",
  ["==", ["geometry-type"], "LineString"],
  ["in", ["get", "class"], ["literal", [...ROAD_CLASSES, "track"]]],
];

const roadSort: ExpressionSpecification = ["index-of", ["get", "class"], ["literal", ROAD_CLASSES]];


/** The style colour a pattern sits on, so editing that colour still changes the map. */
function patternBg(spec: StyleSpec, layer: PatternLayer) {
  const c = spec.colors;
  if (layer === "landuse") return derivedColors(spec).landuse;
  return layer === "water" ? c.water : layer === "green" ? c.green : layer === "forest" ? c.forest : c.buildings[0];
}

/**
 * Picks one of `values` per building by feature id. Tile ids are OSM id × 10 + type, and
 * neighbouring buildings often have consecutive OSM ids, so golden-ratio hashing scatters
 * consecutive ids evenly.
 */
function byBuilding(values: string[]): string | ExpressionSpecification {
  if (values.length === 1) return values[0];
  return [
    "match",
    [
      "floor",
      ["*", ["%", ["*", ["floor", ["/", ["abs", ["to-number", ["id"], 0]], 10]], 0.6180339887], 1], values.length],
    ],
    ...values.slice(0, -1).flatMap((v, i) => [i, v]),
    values[values.length - 1],
  ] as unknown as ExpressionSpecification;
}

function patternFor(spec: StyleSpec, layer: PatternLayer): PatternSpec | undefined {
  const p = spec.patterns?.[layer];
  if (p) return { ...p, bg: patternBg(spec, layer) };
  if (layer === "water" && spec.waterPattern) {
    return { type: "dots", color: spec.colors.waterDots, bg: spec.colors.water, spacing: 8, width: 0.65 };
  }
  return undefined;
}

/** Fill paint for a layer: its pattern if the style defines one, else the flat colour. */
function fill(spec: StyleSpec, layer: PatternLayer, color: string | ExpressionSpecification) {
  const p = patternFor(spec, layer);
  if (!p) return { "fill-color": color };
  if (p.type === "glyphs") {
    // Text-mode art: the layer's colours become the characters, on the land colour.
    const inks = layer === "buildings" ? spec.colors.buildings : [patternBg(spec, layer)];
    return { "fill-pattern": byBuilding(inks.map((ink) => patternId({ ...p, color: ink, bg: spec.colors.land }))) };
  }
  return { "fill-pattern": patternId(p) };
}

/** Mixes two hex colours; used to derive optional colours a style has not set. */
export function mix(a: string, b: string, t: number) {
  const hex = (x: string) => parseInt(x.replace("#", ""), 16);
  const [A, B] = [hex(a), hex(b)];
  const ch = (sh: number) =>
    Math.round((((A >> sh) & 255) * (1 - t) + ((B >> sh) & 255) * t))
      .toString(16)
      .padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** Resolved values for the optional element colours, for display in the editor. */
export function derivedColors(spec: StyleSpec) {
  const c = spec.colors;
  return {
    landuse: c.landuse ?? mix(c.land, c.outline, 0.07),
    aeroway: c.aeroway ?? mix(c.land, c.outline, 0.16),
    waterway: c.waterway ?? c.water,
    transit: c.transit ?? c.rail,
  };
}

/** Place-name and water-name layers, styled to sit with the rest of the poster. */
function labelLayers(spec: StyleSpec): LayerSpecification[] {
  const l: LabelSpec = spec.labels ?? {};
  const scale = l.scale ?? 1;
  const layout = {
    "text-font": [l.bold ? "Noto Sans Bold" : "Noto Sans Regular"],
    "text-field": l.uppercase ? ["upcase", ["get", "name"]] : ["get", "name"],
    "text-letter-spacing": l.letterSpacing ?? 0.05,
    "text-max-width": 7,
    "text-padding": 6,
  } as const;
  const paint = {
    "text-color": l.color ?? spec.colors.text,
    "text-halo-color": l.halo ?? spec.colors.land,
    "text-halo-width": 1.4,
    "text-halo-blur": 0.4,
  } as const;

  return [
    {
      id: "label-place",
      type: "symbol",
      source: SRC,
      "source-layer": "place",
      filter: [
        "in",
        ["get", "class"],
        ["literal", ["city", "town", "village", "suburb", "neighbourhood", "quarter", "hamlet"]],
      ],
      layout: {
        ...layout,
        "text-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          ["*", ["match", ["get", "class"], "city", 15, "town", 12, 10], scale],
          16,
          ["*", ["match", ["get", "class"], "city", 30, "town", 24, "suburb", 20, 16], scale],
        ],
        "text-transform": l.uppercase ? "uppercase" : "none",
      },
      paint,
    } as unknown as LayerSpecification,
    {
      id: "label-water",
      type: "symbol",
      source: SRC,
      "source-layer": "water_name",
      layout: {
        ...layout,
        "text-size": ["*", 13, scale],
        "text-letter-spacing": (l.letterSpacing ?? 0.05) + 0.1,
      },
      paint: { ...paint, "text-color": l.color ?? spec.colors.text },
    } as unknown as LayerSpecification,
  ];
}

export interface MapStyleOptions {
  labels?: boolean;
  highlights?: Highlight[];
  /** A shape being drawn: shown as dots and a dashed line, never exported. */
  draft?: [number, number][];
}

/**
 * Highlight fills and outlines. Kept as GeoJSON sources so MapLibre's style diff only
 * swaps the data when a highlight changes, instead of rebuilding the map.
 */
function highlightLayers(spec: StyleSpec, opts: MapStyleOptions) {
  const sources: StyleSpecification["sources"] = {};
  const layers: LayerSpecification[] = [];
  const hl = opts.highlights ?? [];
  if (hl.length) {
    sources.highlights = {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: hl.flatMap((h) => {
          const areas = h.shapes.filter((sh) => sh.kind === "area");
          const lines = h.shapes.filter((sh) => sh.kind === "line");
          const properties = { color: h.color, opacity: h.opacity };
          return [
            ...(h.merge === false
              ? areas.map((sh) => ({
                  type: "Feature" as const,
                  properties,
                  geometry: { type: "Polygon" as const, coordinates: [[...sh.points, sh.points[0]]] },
                }))
              : areas.length
                ? [{ type: "Feature" as const, properties, geometry: mergedAreas(h.shapes, areas) }]
                : []),
            ...lines.map((sh) => ({
              type: "Feature" as const,
              properties,
              geometry: { type: "LineString" as const, coordinates: sh.points },
            })),
          ];
        }),
      },
    };
    const isArea: ExpressionSpecification = ["==", ["geometry-type"], "Polygon"];
    // ("Polygon" also matches MultiPolygon features in MapLibre filters.)
    layers.push(
      {
        id: "highlight-fill",
        type: "fill",
        source: "highlights",
        filter: isArea,
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"] },
      },
      {
        id: "highlight-line",
        type: "line",
        source: "highlights",
        filter: isArea,
        layout: { "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 2 },
      },
      {
        // A highlighted road, river or railway: a broad translucent band over it,
        // never fainter than half strength so a thin street still reads.
        id: "highlight-path",
        type: "line",
        source: "highlights",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-opacity": ["max", ["get", "opacity"], 0.5],
          "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 3, 16, 12, 20, 120],
        },
      },
    );
  }
  const d = opts.draft ?? [];
  if (d.length) {
    sources.draft = {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          ...(d.length > 1
            ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: d } }]
            : []),
          ...d.map((p) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: p } })),
        ],
      },
    };
    layers.push(
      {
        id: "draft-line",
        type: "line",
        source: "draft",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": spec.colors.text, "line-width": 2, "line-dasharray": [2, 1.5] },
      },
      {
        id: "draft-points",
        type: "circle",
        source: "draft",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 5,
          "circle-color": spec.colors.land,
          "circle-stroke-color": spec.colors.text,
          "circle-stroke-width": 2,
        },
      },
    );
  }
  return { sources, layers };
}

export function buildMapStyle(spec: StyleSpec, opts: MapStyleOptions = {}): StyleSpecification {
  const c = spec.colors;
  // Optional element colours fall back to a subtle tint of the style's own palette.
  const landuseColor = c.landuse ?? mix(c.land, c.outline, 0.07);
  const aerowayColor = c.aeroway ?? mix(c.land, c.outline, 0.16);
  const waterwayColor = c.waterway ?? c.water;
  const transitColor = c.transit ?? c.rail;
  const roadLayout = {
    "line-cap": "round",
    "line-join": "round",
    "line-sort-key": roadSort,
  } as const;

  const layers: LayerSpecification[] = [
    { id: "land", type: "background", paint: { "background-color": c.land } },
    {
      // Built-up and institutional areas: hospitals, schools, industry, cemeteries, retail.
      id: "landuse",
      type: "fill",
      source: SRC,
      "source-layer": "landuse",
      filter: [
        "in",
        ["get", "class"],
        ["literal", ["residential", "commercial", "industrial", "retail", "cemetery", "hospital", "school", "university", "stadium", "railway", "quarry"]],
      ],
      paint: fill(spec, "landuse", landuseColor),
    },
    {
      id: "landcover-green",
      type: "fill",
      source: SRC,
      "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["grass", "farmland", "wetland"]]],
      paint: fill(spec, "green", c.green),
    },
    {
      id: "landcover-forest",
      type: "fill",
      source: SRC,
      "source-layer": "landcover",
      filter: ["==", ["get", "class"], "wood"],
      paint: fill(spec, "forest", c.forest),
    },
    {
      id: "landcover-sand",
      type: "fill",
      source: SRC,
      "source-layer": "landcover",
      filter: ["==", ["get", "class"], "sand"],
      paint: { "fill-color": c.sand },
    },
    {
      id: "park",
      type: "fill",
      source: SRC,
      "source-layer": "park",
      paint: fill(spec, "green", c.green),
    },
    {
      id: "green-outline",
      type: "line",
      source: SRC,
      "source-layer": "landcover",
      paint: { "line-color": c.outline, "line-width": spec.outlineWidth },
    },
    {
      id: "aeroway-area",
      type: "fill",
      source: SRC,
      "source-layer": "aeroway",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": aerowayColor },
    },
    {
      id: "water",
      type: "fill",
      source: SRC,
      "source-layer": "water",
      paint: fill(spec, "water", c.water),
    },
    {
      id: "water-outline",
      type: "line",
      source: SRC,
      "source-layer": "water",
      paint: { "line-color": c.outline, "line-width": spec.outlineWidth * 1.5 },
    },
    {
      id: "waterway",
      type: "line",
      source: SRC,
      "source-layer": "waterway",
      // Rivers, canals, streams and ditches, sized by class.
      paint: {
        "line-color": waterwayColor,
        "line-width": [
          "interpolate",
          ["exponential", 2],
          ["zoom"],
          12,
          ["match", ["get", "class"], "river", 1.6, "canal", 1.2, 0.5],
          18,
          ["match", ["get", "class"], "river", 26, "canal", 18, ["literal", 7]],
        ],
      },
    },
    {
      id: "pier",
      type: "line",
      source: SRC,
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["pier", "ferry"]]],
      paint: {
        "line-color": c.outline,
        "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 0.4, 18, 5],
      },
    },
    {
      id: "building",
      type: "fill",
      source: SRC,
      "source-layer": "building",
      // Alternate the palette by feature id, like prettymaps' random building colours.
      paint: fill(spec, "buildings", byBuilding(c.buildings)),
    },
    {
      id: "building-outline",
      type: "line",
      source: SRC,
      "source-layer": "building",
      paint: { "line-color": c.outline, "line-width": spec.outlineWidth },
    },
    ...(spec.roadGlow
      ? [
          {
            id: "road-glow",
            type: "line",
            source: SRC,
            "source-layer": "transportation",
            filter: roadFilter,
            layout: roadLayout,
            paint: {
              "line-color": spec.roadGlow.color,
              "line-opacity": spec.roadGlow.opacity,
              "line-width": roadWidth(spec, spec.roadGlow.widthFactor),
              "line-blur": roadWidth(spec, spec.roadGlow.widthFactor / 2),
            },
          } satisfies LayerSpecification,
        ]
      : []),
    {
      id: "road-casing",
      type: "line",
      source: SRC,
      "source-layer": "transportation",
      filter: roadFilter,
      layout: roadLayout,
      paint: {
        "line-color": c.roadCasing,
        "line-width": roadWidth(spec, 1 + 2 * spec.casingRatio),
      },
    },
    {
      id: "road",
      type: "line",
      source: SRC,
      "source-layer": "transportation",
      filter: roadFilter,
      layout: roadLayout,
      paint: { "line-color": roadColor(spec), "line-width": roadWidth(spec) },
    },
    {
      id: "aeroway-line",
      type: "line",
      source: SRC,
      "source-layer": "aeroway",
      filter: ["==", ["geometry-type"], "LineString"],
      paint: {
        "line-color": aerowayColor,
        "line-width": [
          "interpolate",
          ["exponential", 2],
          ["zoom"],
          11,
          ["match", ["get", "class"], "runway", 2, 0.6],
          16,
          ["match", ["get", "class"], "runway", 26, ["literal", 8]],
        ],
      },
    },
    {
      id: "transit",
      type: "line",
      source: SRC,
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["transit"]]],
      paint: {
        "line-color": transitColor,
        "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 0.4, 18, 4],
        "line-dasharray": [2, 2],
        "line-opacity": 0.8,
      },
    },
    {
      id: "rail",
      type: "line",
      source: SRC,
      "source-layer": "transportation",
      filter: ["==", ["get", "class"], "rail"],
      paint: {
        "line-color": c.rail,
        "line-width": ["interpolate", ["exponential", 2], ["zoom"], 12, 0.5, 18, 6],
        "line-dasharray": [3, 2],
      },
    },
  ];

  const extra = highlightLayers(spec, opts);
  layers.push(...extra.layers);
  if (opts.labels) layers.push(...labelLayers(spec));

  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: { [SRC]: { type: "vector", url: TILES_URL }, ...extra.sources },
    layers,
  };
}

/** Wires a map so pattern images referenced by the style are generated on demand. */
export function registerPatternProvider(map: import("maplibre-gl").Map) {
  map.on("styleimagemissing", (e) => {
    const p = parsePatternId(e.id);
    if (!p || map.hasImage(e.id)) return;
    // Draw tiles at the map's own resolution: a 4K export renders at ~3.6×, and a 2× tile
    // stretched to fit blurs fine detail such as ASCII characters.
    const k = Math.max(2, Math.ceil(map.getPixelRatio()));
    map.addImage(e.id, makePattern(p, k), { pixelRatio: k });
  });
}

/**
 * One highlight's areas as a single shape. A park spanning several map tiles comes back
 * as several pieces that overlap a little at the tile edges; drawn separately, the
 * overlaps show as darker bands and the seams get outlines. Their union fills once and
 * is outlined only around the outside. Cached per shapes array (replaced, never mutated, on
 * each edit), since the style is rebuilt on every change.
 */
const merged = new WeakMap<Highlight["shapes"], MultiPolygon>();
function mergedAreas(shapes: Highlight["shapes"], areas: Highlight["shapes"]): MultiPolygon {
  const hit = merged.get(shapes);
  if (hit) return hit;
  const rings = areas.map((sh) => [[...sh.points, sh.points[0]]] as Ring[]);
  let coordinates: Ring[][];
  try {
    coordinates = union(rings[0], ...rings.slice(1)) as Ring[][];
  } catch {
    // Degenerate input (a self-crossing hand-drawn shape): draw the pieces as they are.
    coordinates = rings;
  }
  const geom = { type: "MultiPolygon" as const, coordinates };
  merged.set(shapes, geom);
  return geom;
}
type Ring = [number, number][];
type MultiPolygon = { type: "MultiPolygon"; coordinates: Ring[][] };
