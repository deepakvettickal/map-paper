/**
 * The shared gallery. GET lists approved entries, newest first. POST adds a poster: the
 * browser sends the form, the config and a WebP thumbnail it has already rendered. The
 * thumbnail goes to R2 and the document records its key, so showing the gallery is a
 * database read plus small images, with no rendering. Only the thumbnail is stored:
 * Download rebuilds the full poster from the config in the browser, exactly as the
 * Download PNG button does, so storage stays small.
 *
 * Anyone can post and the thumbnail can be any picture, so every entry carries an
 * `approved` flag and only approved ones are listed. With GALLERY_AUTO_APPROVE on, new
 * posters are approved at once and a bad one is hidden by setting `approved` to false in
 * Firestore; with it off, each waits for approval and only its maker sees it meanwhile.
 *
 * The form is attached to the matching export this visitor just made (same session,
 * style and place), or stored as a new document when they add a poster without
 * downloading it first.
 *
 * Like /api/event, this is the only path to Firestore; the browser never sees credentials.
 */
import { createDoc, findDocs, patchDoc, type Doc, type FirestoreEnv, type StoredDoc } from "../_lib/firestore";
import { imageUrl } from "../_lib/images";
import { parseSubmission, type Preset } from "../_lib/submission";

interface Env extends FirestoreEnv {
  /** R2 bucket holding the gallery thumbnails; bound in wrangler.toml. */
  GALLERY: R2Bucket;
  /** "true" publishes new posters at once; anything else holds them for approval. Set in wrangler.toml. */
  GALLERY_AUTO_APPROVE?: string;
}

/** Seconds the list is kept in Cloudflare's edge cache, so views do not each read Firestore. */
const LIST_TTL = 60;
const MAX_ITEMS = 500;

interface GalleryFields {
  styleName: string;
  author: string;
  comment: string;
  at: string;
  /** The config as submitted; it can differ slightly from the export it is attached to. */
  preset: Preset;
  /** R2 key of the stored thumbnail. Older entries have none and are rendered in the browser. */
  thumb?: string;
}

function toItem(d: StoredDoc) {
  const g = d.data.gallery as unknown as GalleryFields | undefined;
  const preset = (g?.preset ?? d.data.preset) as unknown as Preset | undefined;
  if (!preset) return null;
  return {
    id: d.id,
    styleName: g?.styleName ?? "Untitled",
    author: g?.author ?? "",
    comment: g?.comment ?? "",
    createdAt: g?.at ?? String(d.data.receivedAt ?? ""),
    preset,
    thumbUrl: g?.thumb ? imageUrl(g.thumb) : undefined,
  };
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...extra } });

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const cache = caches.default;
  const key = new Request(new URL("/api/gallery", ctx.request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    // Sorted by Firestore (composite index in DEPLOY.md), so past MAX_ITEMS the oldest
    // drop off rather than a random selection.
    const docs = await findDocs(ctx.env, "events", { in_gallery: true, approved: true }, MAX_ITEMS, {
      field: "gallery.at",
      direction: "DESCENDING",
    });
    const items = docs.map(toItem).filter((i): i is NonNullable<typeof i> => !!i);
    const res = json({ items }, 200, { "cache-control": `public, max-age=${LIST_TTL}` });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    console.error("gallery list failed", (e as Error).message);
    return json({ items: [] }, 503);
  }
};

/** True when an export looks like the poster being submitted: same style, place and title. */
function samePoster(a: Preset, b: Preset) {
  const near = (x: number, y: number, tol: number) => Math.abs(x - y) <= tol;
  return (
    a.spec?.id === b.spec?.id &&
    a.text?.title === b.text?.title &&
    near(a.view.center[0], b.view.center[0], 1e-4) &&
    near(a.view.center[1], b.view.center[1], 1e-4) &&
    near(a.view.zoom, b.view.zoom, 0.05)
  );
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  let form: FormData;
  try {
    form = await ctx.request.formData();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const parsed = await parseSubmission(form);
  if (!parsed.ok) return new Response(parsed.message, { status: parsed.status });
  const { thumb, preset, session, ...text } = parsed.sub;

  // The image first, under a fresh key, so the document never points at a missing file.
  const thumbKey = `gallery/${crypto.randomUUID()}/thumb.webp`;
  try {
    await ctx.env.GALLERY.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/webp" } });
  } catch (e) {
    console.error("gallery upload failed", (e as Error).message);
    return new Response("The gallery is unavailable right now", { status: 503 });
  }

  const gallery: GalleryFields = { ...text, at: new Date().toISOString(), preset, thumb: thumbKey };

  try {
    // Attach to this visitor's matching download when there is one, so the gallery
    // entry and the export are the same record.
    const exports = session ? await findDocs(ctx.env, "events", { name: "export", session }, 50) : [];
    const match = exports
      .filter((d) => d.data.preset && samePoster(d.data.preset as unknown as Preset, preset))
      .sort((a, b) => String(b.data.receivedAt).localeCompare(String(a.data.receivedAt)))[0];

    const approved = ctx.env.GALLERY_AUTO_APPROVE === "true";
    const fields = { in_gallery: true, approved, gallery: gallery as unknown as Doc };
    const saved = match
      ? await patchDoc(ctx.env, match.name, fields)
      : await createDoc(ctx.env, "events", {
          name: "gallery",
          session,
          receivedAt: gallery.at,
          country: (ctx.request.cf as { country?: string } | undefined)?.country ?? "unknown",
          ...fields,
        });
    // Clear this location's cached list so the new poster shows on the maker's next reload.
    if (approved) ctx.waitUntil(caches.default.delete(new URL("/api/gallery", ctx.request.url).toString()));
    return json({ ...toItem(saved), pending: !approved });
  } catch (e) {
    console.error("gallery submit failed", (e as Error).message);
    // Nothing refers to the image now, so do not leave it behind.
    await ctx.env.GALLERY.delete(thumbKey).catch(() => undefined);
    return new Response("The gallery is unavailable right now", { status: 503 });
  }
};
