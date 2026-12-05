import { allPoints, isCallout, usesTextColor, type Highlight } from "../config/highlight";

/**
 * Where a highlight's label sits, as fractions of the poster width and height so the
 * preview and a 300 DPI export agree. Positions come from projecting the shapes on
 * whichever map is drawing them.
 */
export interface PlacedLabel {
  h: Highlight;
  cx: number;
  cy: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Projects each labelled highlight with `project` (lng/lat to CSS px on a `w`×`h` map). */
export function placeLabels(
  highlights: Highlight[],
  project: (p: [number, number]) => { x: number; y: number },
  w: number,
  h: number,
): PlacedLabel[] {
  return highlights
    .filter((hl) => hl.label.trim() && hl.shapes.length)
    .map((hl) => {
      const pts = allPoints(hl).map(project);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      return {
        h: hl,
        cx: xs.reduce((a, x) => a + x, 0) / xs.length / w,
        cy: ys.reduce((a, y) => a + y, 0) / ys.length / h,
        top: Math.min(...ys) / h,
        bottom: Math.max(...ys) / h,
        left: Math.min(...xs) / w,
        right: Math.max(...xs) / w,
      };
    });
}

/** Styles drawn inside a box; the others are free-standing text. */
const BOXED = new Set(["badge", "bubble"]);

/** A drawn label's box in canvas pixels, for dragging it. */
export interface LabelBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draws placed labels onto a `w`×`h` canvas and returns their boxes. Sizes are % of the shorter side. */
export function drawHighlightLabels(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  labels: PlacedLabel[],
): LabelBox[] {
  const u = Math.min(w, h) / 100;
  const boxes: LabelBox[] = [];
  for (const l of labels) {
    const hl = l.h;
    const size = hl.size * u;
    ctx.save();
    ctx.font = `${size}px "${hl.font}"`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    const boxed = BOXED.has(hl.labelStyle);
    const padX = boxed ? size * 0.55 : size * 0.15;
    const padY = boxed ? size * 0.38 : size * 0.1;
    const bw = ctx.measureText(hl.label).width + padX * 2;
    const bh = size * 1.1 + padY * 2;

    // The shape's centre, and the label's centre moved by its offset.
    const tx = l.cx * w;
    const ty = l.cy * h;
    const mx = tx + hl.offset[0] * u;
    const my = ty + hl.offset[1] * u;
    const x0 = mx - bw / 2;
    const y0 = my - bh / 2;
    boxes.push({ id: hl.id, x: x0, y: y0, w: bw, h: bh });

    // The leader runs to wherever the label is, so its length follows the drag.
    if (isCallout(hl.placement)) drawLeader(ctx, hl, tx, ty, x0, y0, bw, bh, u);

    const ink = usesTextColor(hl.labelStyle) ? hl.textColor : hl.color;
    switch (hl.labelStyle) {
      case "badge":
      case "bubble":
        ctx.fillStyle = hl.color;
        roundBox(ctx, x0, y0, bw, bh);
        ctx.fill();
        if (hl.labelStyle === "bubble") drawTail(ctx, hl, tx, ty, x0, y0, bw, bh, size);
        break;
      case "halo":
        // Outlined in the highlight colour, which always contrasts with the text
        // colour; the paper colour vanished against light text on light maps.
        ctx.strokeStyle = hl.color;
        ctx.lineWidth = size * 0.24;
        ctx.strokeText(hl.label, mx, my);
        break;
      case "shadow":
        // Layered translucent strokes rather than ctx.shadowBlur, which corrupted the
        // canvas once composited through the WebGL effects pass.
        ctx.strokeStyle = "rgba(0, 0, 0, 0.14)";
        for (const k of [0.45, 0.32, 0.2, 0.1]) {
          ctx.lineWidth = size * k;
          ctx.strokeText(hl.label, mx, my + size * 0.06);
        }
        break;
    }
    ctx.fillStyle = ink;
    ctx.fillText(hl.label, mx, my);
    ctx.restore();
  }
  return boxes;
}

function roundBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h * 0.28);
}

/** The point on the box nearest the shape, so the leader meets the box edge. */
function nearestOnBox(tx: number, ty: number, x0: number, y0: number, bw: number, bh: number) {
  return { x: Math.min(Math.max(tx, x0), x0 + bw), y: Math.min(Math.max(ty, y0), y0 + bh) };
}

function drawLeader(
  ctx: CanvasRenderingContext2D,
  hl: Highlight,
  tx: number,
  ty: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  u: number,
) {
  if (tx >= x0 && tx <= x0 + bw && ty >= y0 && ty <= y0 + bh) return;
  // Meet the box at the middle of its nearer side, which reads cleaner than a corner.
  const end = nearestOnBox(tx, ty, x0, y0, bw, bh);
  const ey = y0 + bh / 2;
  const ex = end.x;
  ctx.strokeStyle = hl.color;
  ctx.fillStyle = hl.color;
  ctx.lineWidth = Math.max(1, 0.25 * u);
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  if (hl.leader === "elbow") {
    // Diagonal out of the shape, then level into the label, like a callout in a manual.
    const kx = tx + (ex - tx) * 0.45;
    ctx.lineTo(kx, ey);
    ctx.lineTo(ex, ey);
  } else if (hl.leader === "curve") {
    ctx.quadraticCurveTo(tx, ey, ex, ey);
  } else {
    ctx.lineTo(end.x, end.y);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(tx, ty, 0.6 * u, 0, Math.PI * 2);
  ctx.fill();
}

/** A small triangle on the bubble's edge, pointing back towards the shape. */
function drawTail(
  ctx: CanvasRenderingContext2D,
  hl: Highlight,
  tx: number,
  ty: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  size: number,
) {
  if (tx >= x0 && tx <= x0 + bw && ty >= y0 && ty <= y0 + bh) return;
  const cx = x0 + bw / 2;
  const cy = y0 + bh / 2;
  const below = ty > y0 + bh;
  const above = ty < y0;
  const t = size * 0.45;
  ctx.fillStyle = hl.color;
  ctx.beginPath();
  if (below || above) {
    const edge = below ? y0 + bh : y0;
    const bx = Math.min(Math.max(tx, x0 + t * 1.5), x0 + bw - t * 1.5);
    ctx.moveTo(bx - t, edge);
    ctx.lineTo(bx + t, edge);
    ctx.lineTo(bx + (tx > cx ? t : -t) * 0.4, edge + (below ? t * 1.4 : -t * 1.4));
  } else {
    const edge = tx > cx ? x0 + bw : x0;
    ctx.moveTo(edge, cy - t);
    ctx.lineTo(edge, cy + t);
    ctx.lineTo(edge + (tx > cx ? t * 1.4 : -t * 1.4), cy);
  }
  ctx.fill();
}

/** Waits for the fonts the highlight labels use, so the first canvas draw is right. */
export async function loadLabelFonts(highlights: Highlight[]) {
  await Promise.all([...new Set(highlights.map((h) => h.font))].map((f) => document.fonts.load(`32px "${f}"`)));
}
