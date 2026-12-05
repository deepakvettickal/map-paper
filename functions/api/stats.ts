/**
 * GET /api/stats: the gallery footer's totals. Kept in Cloudflare's edge cache for ten
 * minutes, so however busy the gallery gets, Firestore sees a handful of small queries
 * an hour.
 */
import type { FirestoreEnv } from "../_lib/firestore";
import { loadStats } from "../_lib/stats";

const TTL = 600;

export const onRequestGet: PagesFunction<FirestoreEnv> = async (ctx) => {
  const cache = caches.default;
  const key = new Request(new URL("/api/stats", ctx.request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const res = new Response(JSON.stringify(await loadStats(ctx.env)), {
      headers: { "content-type": "application/json", "cache-control": `public, max-age=${TTL}` },
    });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    console.error("stats failed", (e as Error).message);
    return new Response("null", { status: 503, headers: { "content-type": "application/json" } });
  }
};
