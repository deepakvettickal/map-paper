const MACBOOK_NOTCHES: Record<string, { width: number; height: number }> = {
  "macbook-air-13": { width: 0.1311, height: 0.036 },
  "macbook-air-15": { width: 0.12236, height: 0.03375 },
  "macbook-pro-14": { width: 0.12236, height: 0.0315 },
  "macbook-pro-16": { width: 0.10925, height: 0.02925 },
};

export interface NotchBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function macbookNotchBounds(
  sizeId: string,
  width: number,
  height: number,
  enabled = true,
): NotchBounds | null {
  const notch = MACBOOK_NOTCHES[sizeId];
  if (!enabled || !notch) return null;

  const notchWidth = width * notch.width;
  return {
    x: (width - notchWidth) / 2,
    y: 0,
    width: notchWidth,
    height: height * notch.height,
  };
}

export function macbookNotchContourBounds(
  sizeId: string,
  width: number,
  height: number,
  enabled = true,
  borderInset = 0,
): NotchBounds | null {
  const notch = macbookNotchBounds(sizeId, width, height, enabled);
  if (!notch) return null;

  const scale = Math.min(width, height);
  const extra = Math.max(0, borderInset - scale * 0.005);
  const sideMargin = scale * 0.0039 + extra;
  const bottomMargin = scale * 0.005 + extra;
  return {
    x: notch.x - sideMargin,
    y: notch.y,
    width: notch.width + 2 * sideMargin,
    height: notch.height + bottomMargin,
  };
}

export function macbookNotchClipPath(sizeId: string, width: number, height: number) {
  const notch = macbookNotchBounds(sizeId, width, height);
  if (!notch) return undefined;

  const left = notch.x;
  const right = notch.x + notch.width;
  const bottom = notch.y + notch.height;
  const radius = notch.height * 0.3;
  const point = (value: number) => Number(value.toFixed(2));
  return `path("M 0 0 H ${point(left)} V ${point(bottom - radius)} Q ${point(left)} ${point(bottom)} ${point(left + radius)} ${point(bottom)} H ${point(right - radius)} Q ${point(right)} ${point(bottom)} ${point(right)} ${point(bottom - radius)} V 0 H ${width} V ${height} H 0 Z")`;
}

function traceNotchContour(
  ctx: CanvasRenderingContext2D,
  notch: NotchBounds,
  cutout: NotchBounds,
  startY: number,
  cornerInset: number,
) {
  const radius = cutout.height * 0.3 + cornerInset;
  const bottom = notch.y + notch.height;
  const right = notch.x + notch.width;
  const curveTop = Math.max(startY, cutout.y + cutout.height - radius);
  const curveLeft = cutout.x + radius;
  const curveRight = cutout.x + cutout.width - radius;

  ctx.beginPath();
  ctx.moveTo(notch.x, startY);
  ctx.lineTo(notch.x, curveTop);
  ctx.quadraticCurveTo(notch.x, bottom, curveLeft, bottom);
  ctx.lineTo(curveRight, bottom);
  ctx.quadraticCurveTo(right, bottom, right, curveTop);
  ctx.lineTo(right, startY);
}

export function clearMacbookNotchArea(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sizeId: string,
) {
  const notch = macbookNotchBounds(sizeId, width, height);
  if (!notch) return;

  const radius = notch.height * 0.3;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.moveTo(notch.x, 0);
  ctx.lineTo(notch.x + notch.width, 0);
  ctx.lineTo(notch.x + notch.width, notch.height - radius);
  ctx.quadraticCurveTo(
    notch.x + notch.width,
    notch.height,
    notch.x + notch.width - radius,
    notch.height,
  );
  ctx.lineTo(notch.x + radius, notch.height);
  ctx.quadraticCurveTo(notch.x, notch.height, notch.x, notch.height - radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function clearMacbookNotchTopRule(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sizeId: string,
  borderInset: number,
  lineWidth: number,
) {
  const contour = macbookNotchContourBounds(
    sizeId, width, height, true, borderInset,
  );
  if (!contour) return;

  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.clearRect(contour.x, borderInset - lineWidth / 2, contour.width, lineWidth);
  ctx.restore();
}

export function macbookNotchContourWidth(width: number, height: number) {
  return Math.max(1, Math.min(width, height) * 0.0015);
}

export function drawMacbookNotchContour(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sizeId: string,
  color: string,
  borderInset: number,
  enabled = true,
  frameColor?: string,
) {
  const cutout = macbookNotchBounds(sizeId, width, height, enabled);
  const notch = macbookNotchContourBounds(
    sizeId, width, height, enabled, borderInset,
  );
  if (!cutout || !notch) return;

  ctx.save();
  const cornerInset = Math.min(width, height) * 0.0015;
  if (frameColor && borderInset > 0) {
    traceNotchContour(ctx, notch, cutout, borderInset, cornerInset);
    ctx.lineTo(notch.x + notch.width, 0);
    ctx.lineTo(notch.x, 0);
    ctx.closePath();
    ctx.fillStyle = frameColor;
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = macbookNotchContourWidth(width, height);
  ctx.lineJoin = "round";
  traceNotchContour(ctx, notch, cutout, borderInset, cornerInset);
  ctx.stroke();
  ctx.restore();
}

export function drawMacbookNotchFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sizeId: string,
  borderInset: number,
  colors: { frame: string; text: string },
) {
  clearMacbookNotchTopRule(
    ctx, width, height, sizeId, borderInset,
    macbookNotchContourWidth(width, height),
  );
  drawMacbookNotchContour(
    ctx, width, height, sizeId, colors.text, borderInset, true, colors.frame,
  );
}
