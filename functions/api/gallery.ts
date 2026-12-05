/**
 * The shared gallery. GET lists every event document flagged `in_gallery`, newest
 * first. POST adds a poster: the browser sends the form, the config and a WebP
 * thumbnail it has already rendered. The thumbnail goes to R2 and the document records
 * its key, so showing the gallery is a database read plus small images, with no
 * rendering. Only the thumbnail is stored: Download rebuilds the full poster from the
 * config in the browser, exactly as the Download PNG button does, so storage stays small.
 *
 * The form is attached to the matching export this visitor just made (same session,
 * style and place) and flagged, or stored as a new document when they add a poster
 * without downloading it first.
 *
 * Like /api/event, this is the only path to Firestore; the browser never sees credentials.
 */
import { createDoc, findDocs, patchDoc, type Doc, type FirestoreEnv, type StoredDoc } from "../_lib/firestore";
import { imageUrl } from "../_lib/images";

interface Env extends FirestoreEnv {
  /** R2 bucket holding the gallery images; bound in the Pages project settings. */
  GALLERY: R2Bucket;
}

const MAX_META = 64 * 1024;
const MAX_THUMB = 2 * 1024 * 1024;
const LIMITS = { styleName: 60, author: 40, comment: 280 };

interface Preset {
  app: string;
  version: number;
  spec: { id: string };
  view: { center: [number, number]; zoom: number };
  text: { title: string };
}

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
  try {
    const docs = await findDocs(ctx.env, "events", { in_gallery: true });
    const items = docs
      .map(toItem)
      .filter((i): i is NonNullable<typeof i> => !!i)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // A short cache keeps a busy gallery cheap without hiding new posters for long.
    return json({ items }, 200, { "cache-control": "public, max-age=30" });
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

/** Checks a file's first bytes, so only real WebP images reach the bucket. */
async function isWebp(f: File) {
  const ascii = String.fromCharCode(...new Uint8Array(await f.slice(0, 12).arrayBuffer()));
  return ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP";
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  let form: FormData;
  try {
    form = await ctx.request.formData();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const meta = form.get("meta");
  const thumb = form.get("thumb");
  if (typeof meta !== "string" || meta.length > MAX_META) return new Response("Bad request", { status: 400 });
  if (!(thumb instanceof File)) return new Response("The poster image is missing", { status: 400 });
  if (thumb.size > MAX_THUMB) return new Response("That poster is too large to share", { status: 413 });
  if (!(await isWebp(thumb))) return new Response("That is not a poster image", { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(meta);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const text = (k: keyof typeof LIMITS) => (typeof body[k] === "string" ? (body[k] as string).trim().slice(0, LIMITS[k]) : "");
  const styleName = text("styleName");
  const preset = body.preset as Preset | undefined;
  if (!styleName) return new Response("Give the style a name", { status: 400 });
  if (!preset || preset.app !== "map-paper" || preset.version !== 1 || !preset.spec || !Array.isArray(preset.view?.center)) {
    return new Response("That is not a map-paper poster", { status: 400 });
  }
  const session = typeof body.session === "string" ? body.session.slice(0, 64) : "";

  // The image first, under a fresh key, so the document never points at a missing file.
  const thumbKey = `gallery/${crypto.randomUUID()}/thumb.webp`;
  try {
    await ctx.env.GALLERY.put(thumbKey, thumb.stream(), { httpMetadata: { contentType: "image/webp" } });
  } catch (e) {
    console.error("gallery upload failed", (e as Error).message);
    return new Response("The gallery is unavailable right now", { status: 503 });
  }

  const gallery: GalleryFields = {
    styleName,
    author: text("author"),
    comment: text("comment"),
    at: new Date().toISOString(),
    preset,
    thumb: thumbKey,
  };

  try {
    // Attach to this visitor's matching download when there is one, so the gallery
    // entry and the export are the same record.
    const exports = session ? await findDocs(ctx.env, "events", { name: "export", session }, 50) : [];
    const match = exports
      .filter((d) => d.data.preset && samePoster(d.data.preset as unknown as Preset, preset))
      .sort((a, b) => String(b.data.receivedAt).localeCompare(String(a.data.receivedAt)))[0];

    const fields = { in_gallery: true, gallery: gallery as unknown as Doc };
    const saved = match
      ? await patchDoc(ctx.env, match.name, fields)
      : await createDoc(ctx.env, "events", {
          name: "gallery",
          session,
          receivedAt: gallery.at,
          country: (ctx.request.cf as { country?: string } | undefined)?.country ?? "unknown",
          ...fields,
        });
    return json(toItem(saved));
  } catch (e) {
    console.error("gallery submit failed", (e as Error).message);
    // Nothing refers to the image now, so do not leave it behind.
    await ctx.env.GALLERY.delete(thumbKey).catch(() => undefined);
    return new Response("The gallery is unavailable right now", { status: 503 });
  }
};
