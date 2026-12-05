// Fill the gallery from real downloads. Lists export events that suit a public
// gallery and, with --apply, flags them in_gallery with generated names.
//
//   FIREBASE_PROJECT_ID=… FIREBASE_CLIENT_EMAIL=… FIREBASE_PRIVATE_KEY="$(cat key.pem)" \
//     node scripts/gallery-seed.ts [--country GB] [--max-zoom 15.5] [--limit 12] [--apply]
//
// Without --apply nothing is written: it prints what it would add.
//
// "Not too specific" means zoomed out to street-grid level or wider (--max-zoom) and
// no highlights, so the gallery shows neighbourhoods rather than someone's front door.
// Exports are anonymous, so there is no "made by me" filter; --country is the closest.
import { findDocs, patchDoc, type Doc, type FirestoreEnv } from "../functions/_lib/firestore.ts";
import { handle, styleName } from "../src/gallery/names.ts";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const country = opt("country", "GB");
const maxZoom = Number(opt("max-zoom", "15.5"));
const limit = Number(opt("limit", "12"));
const apply = args.includes("--apply");

const env = {
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID ?? "",
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL ?? "",
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY ?? "",
} satisfies FirestoreEnv;
if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
  console.error("Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY first.");
  process.exit(1);
}

interface P {
  spec: { id: string };
  view: { center: [number, number]; zoom: number };
  text: { title: string };
  highlights?: unknown[];
}

const docs = await findDocs(env, "events", { name: "export", country }, 1000);
const seen = new Set<string>();
const picks = docs
  .filter((d) => {
    const p = d.data.preset as unknown as P | undefined;
    if (!p?.view || d.data.in_gallery) return false;
    if (p.view.zoom > maxZoom || p.highlights?.length) return false;
    // One poster per style and neighbourhood (about 1 km), so the gallery is varied.
    const key = `${p.spec.id}:${p.view.center.map((c) => c.toFixed(2)).join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  })
  .sort((a, b) => String(b.data.receivedAt).localeCompare(String(a.data.receivedAt)))
  .slice(0, limit);

console.log(`${docs.length} ${country} exports, ${picks.length} picked (zoom ≤ ${maxZoom}, no highlights):\n`);
for (const d of picks) {
  const p = d.data.preset as unknown as P;
  const name = styleName();
  console.log(`  ${d.id}  ${p.spec.id.padEnd(16)} z${p.view.zoom.toFixed(1)}  ${p.text.title || "(untitled)"}  →  "${name}"`);
  if (apply) {
    await patchDoc(env, d.name, {
      in_gallery: true,
      gallery: { styleName: name, author: handle(), comment: "", at: String(d.data.receivedAt) } as Doc,
    });
  }
}
console.log(apply ? "\nFlagged in_gallery." : "\nDry run. Add --apply to flag these.");
