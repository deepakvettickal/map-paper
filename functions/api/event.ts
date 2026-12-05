/**
 * Telemetry sink: the only way anything reaches the database.
 *
 * Runs on Cloudflare Pages. The browser posts an anonymous event here; this
 * function validates it, throws away anything it did not ask for, and writes to
 * Firestore with a service account that only exists as a Worker secret. Firestore
 * rules deny all client access (see firestore.rules), so the database cannot be
 * read or written from a browser even if someone lifts the project id.
 */
import { createDoc, type Doc, type FirestoreEnv } from "../_lib/firestore";

interface Env extends FirestoreEnv {
  /** Optional: skip writes while testing. */
  TELEMETRY_DISABLED?: string;
}

const EVENTS = ["visit", "export", "randomise", "preset_import", "preset_export"] as const;
type EventName = (typeof EVENTS)[number];

// A preset is a few KB, but highlights store every point of the objects picked; the
// same limit as a gallery submission, so a poster that can be shared is also counted.
const MAX_BODY = 400 * 1024;

/** Keeps the payload to the fields we expect, at sane sizes. */
function clean(body: Record<string, unknown>): Record<string, unknown> | null {
  const name = body.name;
  if (typeof name !== "string" || !EVENTS.includes(name as EventName)) return null;
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);

  const out: Record<string, unknown> = {
    name,
    session: str(body.session, 64) ?? "unknown",
    at: str(body.at, 40) ?? new Date().toISOString(),
    style: str(body.style, 64),
    styleName: str(body.styleName, 64),
    theme: str(body.theme, 16),
    referrer: str(body.referrer, 120),
    place: body.place,
    output: body.output,
    render: body.render,
    viewport: body.viewport,
    drift: typeof body.drift === "number" ? body.drift : undefined,
  };
  // The full poster config, kept only for downloads: this is what the gallery will replay.
  if (name === "export" && body.preset && typeof body.preset === "object") out.preset = body.preset;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const ok = new Response(null, { status: 204 });
  try {
    const raw = await ctx.request.text();
    if (raw.length > MAX_BODY) return new Response("payload too large", { status: 413 });

    const parsed = clean(JSON.parse(raw) as Record<string, unknown>);
    if (!parsed) return new Response("bad event", { status: 400 });
    if (ctx.env.TELEMETRY_DISABLED === "true") return ok;

    // Country and user agent come from the edge, not from the client.
    const cf = ctx.request.cf as { country?: string } | undefined;
    const doc = {
      ...parsed,
      country: cf?.country ?? "unknown",
      ua: (ctx.request.headers.get("user-agent") ?? "").slice(0, 180),
      receivedAt: new Date().toISOString(),
    };

    await createDoc(ctx.env, "events", doc as Doc);
  } catch (e) {
    // Never surface internals, and never fail the page because analytics broke.
    console.error("event error", (e as Error).message);
  }
  return ok;
};

/** Anything other than POST gets nothing. */
export const onRequest: PagesFunction<Env> = async (ctx) =>
  ctx.request.method === "POST" ? onRequestPost(ctx) : new Response("method not allowed", { status: 405 });
