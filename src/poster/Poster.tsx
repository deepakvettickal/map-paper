import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { buildMapStyle, registerPatternProvider } from "../engine/buildMapStyle";
import { drawOverlay, loadFonts } from "./drawOverlay";
import { macbookNotchClipPath } from "./macbookNotch";
import { activeBorder, activeEffects, formatCoords, usePoster } from "../store";
import { EffectsRenderer } from "../engine/effects";
import { SIZES } from "../config/sizes";
import { IS_PHONE } from "../config/device";
import { drawHighlightLabels, loadLabelFonts, placeLabels, type LabelBox } from "./highlightLabels";
import type { Shape } from "../config/highlight";


const HINT_KEY = "mp-map-hint";
// Long enough not to nag, short enough that a returning visitor is reminded.
const HINT_EVERY_MS = 30 * 24 * 60 * 60 * 1000;
const HINT_VISIBLE_MS = 9000;

let hintDue: boolean | null = null;

/**
 * True when the explore hint is due, recording that it was shown. Cached per page
 * load because StrictMode runs effects twice in development. Storage failures skip it.
 */
function claimHint(): boolean {
  hintDue ??= readHint();
  return hintDue;
}

function readHint(): boolean {
  try {
    const last = Number(localStorage.getItem(HINT_KEY) ?? 0);
    if (Date.now() - last < HINT_EVERY_MS) return false;
    localStorage.setItem(HINT_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Ray-casting test: is the point inside the ring? */
function inside([x, y]: [number, number], ring: number[][]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Height kept clear at the top of the poster area for the Build / Gallery tabs. */
const TABS_SPACE = 44;

/**
 * Map layers a click can pick, i.e. everything drawn from the tiles except the plain
 * land background and road casings. The topmost hit wins, so a road over a park picks
 * the road.
 */
const PICKABLE = [
  "road", "rail", "transit", "pier", "aeroway-line", "waterway", "building", "water",
  "park", "landcover-green", "landcover-forest", "landcover-sand", "aeroway-area", "landuse",
];

/** Squared distance in px from p to the segment a–b. */
function segDist2(p: maplibregl.Point, a: maplibregl.Point, b: maplibregl.Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
}

/**
 * The shape of whatever is under a click: an area for buildings, parks, water and
 * the like, a line for roads, rails and rivers. Tiles merge neighbouring features into
 * one multi-part feature, so only the part actually under the click is kept.
 */
function shapeAt(map: maplibregl.Map, e: maplibregl.MapMouseEvent): Shape | null {
  const layers = PICKABLE.filter((id) => map.getLayer(id));
  for (const f of map.queryRenderedFeatures(e.point, { layers })) {
    const g = f.geometry;
    type Ring = number[][];
    if (g.type === "Polygon" || g.type === "MultiPolygon") {
      const polys = g.type === "Polygon" ? [g.coordinates as Ring[]] : (g.coordinates as Ring[][]);
      const at: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      const outer = polys.map((p) => p[0]).find((ring) => inside(at, ring));
      // GeoJSON rings repeat the first point at the end; highlights store an open ring.
      if (outer) return { kind: "area", points: outer.slice(0, -1).map(([x, y]) => [x, y] as [number, number]) };
    } else if (g.type === "LineString" || g.type === "MultiLineString") {
      const parts = g.type === "LineString" ? [g.coordinates as Ring] : (g.coordinates as Ring[]);
      const near = (part: Ring) => {
        const px = part.map(([x, y]) => map.project([x, y]));
        return Math.min(...px.slice(1).map((q, i) => segDist2(e.point, px[i], q)));
      };
      const best = parts.reduce((a, b) => (near(b) < near(a) ? b : a));
      return { kind: "line", points: best.map(([x, y]) => [x, y] as [number, number]) };
    }
  }
  return null;
}

/** CSS size of the on-screen poster, read by the exporter to reproduce the framing. */
export const previewSize = { width: 0, height: 0 };

export function Poster() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const overlayEl = useRef<HTMLCanvasElement>(null);
  const fxEl = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<EffectsRenderer | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (!claimHint()) return;
    setHint(true);
    const t = setTimeout(() => setHint(false), HINT_VISIBLE_MS);
    return () => clearTimeout(t);
  }, []);

  const spec = usePoster((s) => s.spec);
  const sizeId = usePoster((s) => s.sizeId);
  const notchContour = usePoster((s) => s.notchContour);
  const jumpToken = usePoster((s) => s.jumpToken);
  const title = usePoster((s) => s.title);
  const subtitle = usePoster((s) => s.subtitle);
  const showCoords = usePoster((s) => s.showCoords);
  const showText = usePoster((s) => s.showText);
  const textPanel = usePoster((s) => s.textPanel);
  const textScale = usePoster((s) => s.textScale);
  const center = usePoster((s) => s.view.center);
  const showLabels = usePoster((s) => s.showLabels);
  const border = usePoster((s) => s.border);
  const borderScale = usePoster((s) => s.borderScale);
  const fxOn = usePoster((s) => s.fxOn);
  const fxAmount = usePoster((s) => s.fxAmount);
  const highlights = usePoster((s) => s.highlights);
  const draft = usePoster((s) => s.draft);
  const highlightTool = usePoster((s) => s.highlightTool);
  const fx = useMemo(() => activeEffects({ spec, fxOn, fxAmount }), [spec, fxOn, fxAmount]);
  const fxKey = JSON.stringify(fx);

  // Fit the poster's aspect ratio into the available area.
  const size = SIZES.find((s) => s.id === sizeId)!;
  const notchClipPath =
    notchContour && size.format === "macbook"
      ? macbookNotchClipPath(sizeId, box.width, box.height)
      : undefined;
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const fit = () => {
      // Phones show the wallpaper nearly edge to edge.
      const pad = IS_PHONE ? 12 : 32;
      const aw = el.clientWidth - pad * 2;
      // Leave room above the poster for the Build / Gallery tabs.
      const ah = el.clientHeight - pad * 2 - TABS_SPACE;
      // Hidden (the gallery is showing): keep the last size rather than collapse to zero.
      if (aw <= 0 || ah <= 0) return;
      const ratio = size.width / size.height;
      const width = Math.floor(Math.min(aw, ah * ratio));
      setBox({ width, height: Math.floor(width / ratio) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [size]);

  // Create the map once.
  useEffect(() => {
    const { view, spec } = usePoster.getState();
    const map = new maplibregl.Map({
      container: mapEl.current!,
      style: buildMapStyle(spec, { labels: usePoster.getState().showLabels }),
      center: view.center,
      zoom: view.zoom,
      bearing: view.bearing,
      attributionControl: false,
      // The art renderer reads the map canvas as a texture after each frame.
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    registerPatternProvider(map);
    map.on("render", () => scheduleFx.current());
    map.on("error", (e) => console.error("map error:", e.error?.message ?? e));
    // The first drag or scroll means the visitor found it; the hint has done its job.
    map.on("movestart", (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) setHint(false);
    });
    // Labels are projected from the map, so they follow it while it moves.
    map.on("move", () => scheduleOverlay.current());
    // Clicks only do something while a highlight tool is active.
    map.on("click", (e) => {
      const s = usePoster.getState();
      if (s.highlightTool === "draw") {
        s.addDraftPoint([e.lngLat.lng, e.lngLat.lat]);
      } else if (s.highlightTool === "pick") {
        const shape = shapeAt(map, e);
        if (shape) s.pickShape(shape);
      }
    });
    map.on("dblclick", (e) => {
      if (usePoster.getState().highlightTool !== "draw") return;
      e.preventDefault();
      usePoster.getState().finishDraft();
    });
    map.on("moveend", (e) => {
      const c = map.getCenter();
      // originalEvent is set only for user gestures (drag, scroll, pinch), not
      // for programmatic jumps — so a manual pan/zoom pins the location.
      const userMoved = !!(e as { originalEvent?: Event }).originalEvent;
      usePoster.getState().setView(
        { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing() },
        userMoved,
      );
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = map;
    return () => map.remove();
  }, []);

  // Live style updates (MapLibre diffs the style, so this is cheap).
  const styled = useRef(false);
  useEffect(() => {
    // Skip the first run: the map was created with this spec and label setting.
    if (!styled.current) {
      styled.current = true;
      if (!highlights.length) return;
    }
    mapRef.current?.setStyle(buildMapStyle(spec, { labels: showLabels, highlights, draft }));
  }, [spec, showLabels, highlights, draft]);

  // A crosshair, and no double-click zoom, while placing a highlight.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = highlightTool ? "crosshair" : "";
    if (highlightTool === "draw") map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  }, [highlightTool]);

  // Jump after a search.
  useEffect(() => {
    if (!jumpToken) return;
    const { view } = usePoster.getState();
    mapRef.current?.jumpTo({ center: view.center, zoom: view.zoom });
  }, [jumpToken]);

  useEffect(() => {
    previewSize.width = box.width;
    previewSize.height = box.height;
    mapRef.current?.resize();
  }, [box]);

  // Redraw frame, text and highlight labels. Labels move with the map, so this also
  // runs (at most once a frame) on every map move.
  const paintOverlay = useRef<() => void>(() => {});
  const scheduleOverlay = useRef<() => void>(() => {});
  /** Label boxes from the last paint, in CSS pixels, so a press can grab one. */
  const labelBoxes = useRef<LabelBox[]>([]);
  useEffect(() => {
    const canvas = overlayEl.current;
    if (!canvas || !box.width) return;
    let ready = false;
    let cancelled = false;
    paintOverlay.current = () => {
      const map = mapRef.current;
      if (!ready || !map) return;
      const dpr = window.devicePixelRatio || 1;
      const w = box.width * dpr;
      const h = box.height * dpr;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, w, h);
      const labels = placeLabels(highlights, (p) => map.project(p), box.width, box.height);
      labelBoxes.current = drawHighlightLabels(ctx, w, h, labels).map((b) => ({
        id: b.id,
        x: b.x / dpr,
        y: b.y / dpr,
        w: b.w / dpr,
        h: b.h / dpr,
      }));
      const notchSizeId = notchContour && size.format === "macbook"
        ? sizeId
        : undefined;
      drawOverlay(ctx, w, h, spec, {
        title,
        subtitle,
        coords: showCoords ? formatCoords(center) : null,
        show: showText,
        panel: textPanel,
        scale: textScale,
        border: activeBorder({ spec, border }),
        borderScale,
      }, notchSizeId);
      scheduleFx.current();
    };
    let frame = 0;
    scheduleOverlay.current = () => {
      if (frame || !highlights.some((h) => h.label.trim())) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paintOverlay.current();
      });
    };
    Promise.all([loadFonts(spec), loadLabelFonts(highlights)]).then(() => {
      if (cancelled) return;
      ready = true;
      paintOverlay.current();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [box, spec, title, subtitle, showCoords, showText, textPanel, textScale, border, borderScale, center, highlights, notchContour, size, sizeId]);

  // Labels can be dragged anywhere. A press on one is caught before MapLibre sees it,
  // so the map does not pan; the drag then moves the label's offset from its shape.
  const posterEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = posterEl.current;
    if (!el) return;
    const hit = (x: number, y: number) => {
      const r = el.getBoundingClientRect();
      const px = x - r.left;
      const py = y - r.top;
      const pad = 6;
      // Last drawn is on top.
      return [...labelBoxes.current]
        .reverse()
        .find((b) => px >= b.x - pad && px <= b.x + b.w + pad && py >= b.y - pad && py <= b.y + b.h + pad);
    };
    const onDown = (e: PointerEvent) => {
      const box = hit(e.clientX, e.clientY);
      if (!box) return;
      e.stopPropagation();
      e.preventDefault();
      const start = usePoster.getState().highlights.find((h) => h.id === box.id)?.offset ?? [0, 0];
      const u = Math.min(el.clientWidth, el.clientHeight) / 100;
      const x0 = e.clientX;
      const y0 = e.clientY;
      el.classList.add("dragging-label");
      const move = (m: PointerEvent) => {
        usePoster.getState().updateHighlight(box.id, {
          offset: [start[0] + (m.clientX - x0) / u, start[1] + (m.clientY - y0) / u],
        });
      };
      const up = () => {
        el.classList.remove("dragging-label");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };
    // MapLibre listens for mouse and touch events too; swallow those that start on a label.
    const block = (e: MouseEvent | TouchEvent) => {
      const p = "touches" in e ? e.touches[0] : e;
      if (p && hit(p.clientX, p.clientY)) e.stopPropagation();
    };
    const hover = (e: PointerEvent) => el.classList.toggle("over-label", !!hit(e.clientX, e.clientY));
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("mousedown", block, true);
    el.addEventListener("touchstart", block, true);
    el.addEventListener("click", block, true);
    el.addEventListener("dblclick", block, true);
    el.addEventListener("pointermove", hover);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("mousedown", block, true);
      el.removeEventListener("touchstart", block, true);
      el.removeEventListener("click", block, true);
      el.removeEventListener("dblclick", block, true);
      el.removeEventListener("pointermove", hover);
    };
  }, []);

  // Art renderer: composite map + overlay through the effects shader, at most once per frame.
  const scheduleFx = useRef<() => void>(() => {});
  useEffect(() => {
    let frame = 0;
    scheduleFx.current = () => {
      if (!fx || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const map = mapRef.current;
        const overlay = overlayEl.current;
        if (!map || !overlay || !fxEl.current || !overlay.width) return;
        fxRef.current ??= new EffectsRenderer(fxEl.current);
        const c = map.getCanvas();
        fxRef.current.render(c, overlay, c.width, c.height, fx);
      });
    };
    scheduleFx.current();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fxKey]);

  return (
    <div ref={wrapRef} className="poster-wrap">
      <div
        ref={posterEl}
        className={`poster${fx ? " fx-on" : ""}`}
        style={{ width: box.width, height: box.height }}
      >
        <div className="poster-art" style={{ clipPath: notchClipPath }}>
          <div ref={mapEl} className="poster-map" />
          <canvas ref={overlayEl} className="poster-overlay" />
          <canvas ref={fxEl} className="poster-fx" />
        </div>
        {hint && (
          <button type="button" className="map-hint" onClick={() => setHint(false)}>
            <span className="map-hint-pointer" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="6" y="3" width="12" height="18" rx="6" />
                <path d="M12 7v3" />
              </svg>
            </span>
            {matchMedia("(pointer: coarse)").matches
              ? "Drag to move · pinch to zoom"
              : "Drag to move · scroll or pinch to zoom"}
          </button>
        )}
      </div>
    </div>
  );
}
