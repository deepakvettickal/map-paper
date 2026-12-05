// Works out the gallery totals that need every event read (the most mapped city and
// the number of countries) and saves them to stats/summary, which /api/stats reads.
// Run monthly by .github/workflows/monthly-stats.yml; the cheap live counts are not here.
//
//   FIREBASE_PROJECT_ID=… FIREBASE_ACCESS_TOKEN="$(gcloud auth print-access-token)" \
//     node scripts/monthly-stats.ts [--apply]
//
// (Or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY instead of the token, as in CI.)
// Without --apply it only prints what it would save.
import { readdirSync, readFileSync } from "node:fs";
import { scanDocs, setDoc, type Doc, type FirestoreEnv } from "../functions/_lib/firestore.ts";

const apply = process.argv.includes("--apply");
const env: FirestoreEnv = {
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID ?? "",
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL ?? "",
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY ?? "",
  FIREBASE_ACCESS_TOKEN: process.env.FIREBASE_ACCESS_TOKEN || undefined,
};
if (!env.FIREBASE_PROJECT_ID || !(env.FIREBASE_ACCESS_TOKEN || (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY))) {
  console.error("Set FIREBASE_PROJECT_ID, and FIREBASE_ACCESS_TOKEN or the service account variables.");
  process.exit(1);
}

interface Place {
  center?: [number, number];
  zoom?: number;
}

// Each style opens at its own place. A download still at that view is someone trying the
// app, not choosing a city, so it does not count towards the most mapped city.
const styleViews: [number, number][] = readdirSync(new URL("../src/styles/", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(new URL(`../src/styles/${f}`, import.meta.url), "utf8")).defaultView?.center)
  .filter(Boolean);

/** Great-circle distance in km. */
function km([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/** Names a spot at city level with OpenStreetMap's Nominatim: one request a month. */
async function cityName([lng, lat]: [number, number]): Promise<{ city: string; country: string } | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=${lat}&lon=${lng}`;
  const res = await fetch(url, { headers: { "user-agent": "map-paper-monthly-stats (github.com/deepakvettickal/map-paper)" } });
  if (!res.ok) return null;
  const j = (await res.json()) as { name?: string; address?: Record<string, string> };
  const a = j.address ?? {};
  const city = a.city ?? a.town ?? a.municipality ?? a.county ?? a.state ?? j.name;
  // Metropolitan areas come back as "Greater London" and the like; the city reads better.
  return city ? { city: city.replace(/^Greater /, ""), country: a.country ?? "" } : null;
}

// Cloudflare's country codes, minus the ones that are not a real place.
const NOT_A_COUNTRY = new Set(["", "unknown", "XX", "T1"]);

const [exports, visits] = await Promise.all([
  scanDocs(env, "events", { name: "export" }, ["place", "session", "country"]),
  scanDocs(env, "events", { name: "visit" }, ["country"]),
]);

// Cluster download centres into cities (anything within 15 km of a cluster's first
// poster joins it), counting each person once per city so re-downloads are one vote.
const CITY_KM = 15;
const clusters: { at: [number, number]; sessions: Set<string> }[] = [];
let skipped = 0;
for (const d of exports) {
  const p = (d.data.place ?? {}) as Place;
  const c = p.center;
  if (!Array.isArray(c) || typeof p.zoom !== "number" || p.zoom < 9) continue;
  if (styleViews.some((v) => km(v, c) < 1)) {
    skipped++;
    continue;
  }
  const session = String(d.data.session ?? d.id);
  const hit = clusters.find((k) => km(k.at, c) < CITY_KM);
  if (hit) hit.sessions.add(session);
  else clusters.push({ at: c, sessions: new Set([session]) });
}
const ranked = clusters.sort((a, b) => b.sessions.size - a.sessions.size);
const named = ranked[0] ? await cityName(ranked[0].at) : null;
const top = named ? { ...named, sessions: ranked[0].sessions } : null;

const countries = new Set(
  [...visits, ...exports].map((d) => String(d.data.country ?? "")).filter((c) => !NOT_A_COUNTRY.has(c)),
);

const summary = {
  mostMappedCity: top?.city ?? null,
  mostMappedCountry: top?.country ?? null,
  mostMappedTimes: top?.sessions.size ?? 0,
  countries: countries.size,
  updatedAt: new Date().toISOString(),
};

console.log(`${exports.length} exports, ${visits.length} visits read; ${skipped} unchanged style views skipped.\n\nTop spots (people):`);
for (const r of ranked.slice(0, 8)) console.log(`  ${String(r.sessions.size).padStart(4)}  ${r.at.map((x) => x.toFixed(3)).join(", ")}`);
console.log(`\nCountries: ${countries.size} (${[...countries].sort().join(" ")})\n`);
console.log(summary);

if (apply) {
  await setDoc(env, "stats/summary", summary as unknown as Doc);
  console.log("\nSaved to stats/summary.");
} else {
  console.log("\nDry run. Add --apply to save.");
}
