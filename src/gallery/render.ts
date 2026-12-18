import type { Preset } from "../config/preset";
import { SIZES, pixelSize, DEFAULT_SIZE_ID } from "../config/sizes";
import { renderPoster } from "../engine/exportPng";
import { scaleEffects, hasEffects } from "../engine/effects";
import { activeGrid, formatCoords } from "../store";

// Configs saved before the preview size was recorded are framed on an imagined preview
// with this long side, in CSS px: about a laptop's.
const FRAME_LONG_SIDE = 1100;

export function aspect(p: Preset) {
  const size = SIZES.find((z) => z.id === p.output?.sizeId) ?? SIZES.find((z) => z.id === DEFAULT_SIZE_ID)!;
  return size.width / size.height;
}

/** Renders a saved config to a PNG, `width` pixels wide (or full size when omitted). */
export function renderPreset(p: Preset, width?: number): Promise<Blob> {
  const ratio = aspect(p);
  // Framed on the maker's own preview when the config records it; older configs fall
  // back to a laptop-sized preview.
  const previewWidth = p.frame?.width ?? (ratio >= 1 ? FRAME_LONG_SIDE : Math.round(FRAME_LONG_SIDE * ratio));
  const previewHeight = p.frame?.height ?? Math.round(previewWidth / ratio);
  const size = SIZES.find((z) => z.id === p.output?.sizeId) ?? SIZES.find((z) => z.id === DEFAULT_SIZE_ID)!;
  const out = width ? { width, height: Math.round(width / ratio) } : pixelSize(size, p.output?.dpi ?? 300);
  const fx = p.effects?.on !== false && hasEffects(p.spec.effects) ? scaleEffects(p.spec.effects, p.effects?.amount ?? 0.5) : null;
  return renderPoster({
    spec: p.spec,
    view: { center: p.view.center, zoom: p.view.zoom, bearing: p.view.bearing ?? 0 },
    text: {
      title: p.text.title,
      subtitle: p.text.subtitle,
      coords: p.text.coords ? formatCoords(p.view.center) : null,
      show: p.text.show,
      panel: p.text.panel ?? false,
      scale: p.text.scale,
      border: p.border?.type ?? p.spec.border ?? "plain",
      borderScale: p.border?.scale ?? 1,
      grid: activeGrid({ spec: p.spec, grid: p.grid?.on ?? null, gridScale: p.grid?.scale ?? 1 }),
    },
    previewWidth,
    previewHeight,
    ...out,
    fx,
    labels: p.map?.labels ?? false,
    highlights: p.highlights,
  });
}

// One render at a time: each one is a whole hidden map, and the GPU and tile server
// both prefer a queue to a stampede.
let queue: Promise<unknown> = Promise.resolve();

const cache = new Map<string, Promise<string>>();

/**
 * A gallery item's thumbnail, rendered once per page load. Switching tabs unmounts
 * the gallery, and re-rendering every poster each time would be slow.
 */
export function cachedThumbnail(id: string, p: Preset, width: number): Promise<string> {
  let job = cache.get(id);
  if (!job) {
    job = thumbnail(p, width);
    // A failure is not cached, so the next visit tries again.
    job.catch(() => cache.delete(id));
    cache.set(id, job);
  }
  return job;
}

/** Long side of the stored gallery thumbnail: sharp on a retina grid, still small. */
const THUMB_LONG_SIDE = 1100;

/**
 * The WebP thumbnail stored with a gallery entry. It is rendered directly at thumbnail
 * size; the full poster is never stored, since Download rebuilds it from the config.
 */
export async function galleryThumbnail(p: Preset): Promise<Blob> {
  const ratio = aspect(p);
  const png = await renderPreset(p, ratio >= 1 ? THUMB_LONG_SIDE : Math.round(THUMB_LONG_SIDE * ratio));
  const bitmap = await createImageBitmap(png);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not make the thumbnail"))), "image/webp", 0.8),
  );
}

/** A thumbnail object URL for a config, rendered in turn with every other request. */
export function thumbnail(p: Preset, width: number): Promise<string> {
  const job = queue.then(() => renderPreset(p, width)).then((b) => URL.createObjectURL(b));
  queue = job.catch(() => undefined);
  return job;
}
