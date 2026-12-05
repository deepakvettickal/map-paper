/**
 * Serves a stored gallery image from R2. Keys are random and never rewritten, so the
 * response can be cached for a year by the browser and Cloudflare's edge alike.
 */
import { IMAGE_KEY } from "../../_lib/images";

interface Env {
  GALLERY: R2Bucket;
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const path = ctx.params.path;
  const key = Array.isArray(path) ? path.join("/") : String(path ?? "");
  if (!IMAGE_KEY.test(key)) return new Response("Not found", { status: 404 });
  // Pages Functions are not cached by Cloudflare on their own; the Cache API keeps each
  // thumbnail at the edge, so repeat views skip R2 entirely.
  const cache = caches.default;
  const hit = await cache.match(ctx.request);
  if (hit) return hit;
  const obj = await ctx.env.GALLERY.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const res = new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      etag: obj.httpEtag,
    },
  });
  ctx.waitUntil(cache.put(ctx.request, res.clone()));
  return res;
};
