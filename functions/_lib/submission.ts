/**
 * Checks a gallery submission: the only public write path, so everything from the
 * browser is untrusted here. Shared by the Pages Function and the localhost mock, and
 * tested in tests/submission.test.ts.
 */

export const LIMITS = { styleName: 60, author: 40, comment: 280 };
// Highlights store every point of the objects picked, so a big park can make the config
// well over 100 KB. Two copies (the export and the gallery entry) must still fit in one
// 1 MiB Firestore document.
export const MAX_META = 400 * 1024;
export const MAX_THUMB = 2 * 1024 * 1024;

export interface Preset {
  app: string;
  version: number;
  spec: { id: string };
  view: { center: [number, number]; zoom: number };
  text: { title: string };
}

export interface Submission {
  styleName: string;
  author: string;
  comment: string;
  session: string;
  preset: Preset;
  thumb: File;
}

export type Parsed = { ok: true; sub: Submission } | { ok: false; status: number; message: string };

const fail = (status: number, message: string): Parsed => ({ ok: false, status, message });

/** Checks a file's first bytes, so only real WebP images reach the bucket. */
async function isWebp(f: File) {
  const ascii = String.fromCharCode(...new Uint8Array(await f.slice(0, 12).arrayBuffer()));
  return ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP";
}

export async function parseSubmission(form: FormData): Promise<Parsed> {
  const meta = form.get("meta");
  const thumb = form.get("thumb");
  if (typeof meta !== "string") return fail(400, "Bad request");
  if (meta.length > MAX_META) return fail(413, "This poster's highlights are too detailed to share");
  if (!(thumb instanceof File)) return fail(400, "The poster image is missing");
  if (thumb.size > MAX_THUMB) return fail(413, "That poster is too large to share");
  if (!(await isWebp(thumb))) return fail(400, "That is not a poster image");

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(meta);
  } catch {
    return fail(400, "Bad request");
  }
  if (!body || typeof body !== "object") return fail(400, "Bad request");
  const text = (k: keyof typeof LIMITS) => (typeof body[k] === "string" ? (body[k] as string).trim().slice(0, LIMITS[k]) : "");
  const styleName = text("styleName");
  if (!styleName) return fail(400, "Give the style a name");
  const preset = body.preset as Preset | undefined;
  if (
    !preset ||
    preset.app !== "map-paper" ||
    (preset.version !== 1 && preset.version !== 2) ||
    !preset.spec ||
    !Array.isArray(preset.view?.center)
  ) {
    return fail(400, "That is not a map-paper poster");
  }
  return {
    ok: true,
    sub: {
      styleName,
      author: text("author"),
      comment: text("comment"),
      session: typeof body.session === "string" ? body.session.slice(0, 64) : "",
      preset,
      thumb,
    },
  };
}
