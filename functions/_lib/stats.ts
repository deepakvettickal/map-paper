/**
 * The gallery's footer totals. Four are live counts, which Firestore's count
 * aggregation bills at one read per thousand matches. The rest need every event read,
 * so a monthly job (scripts/monthly-stats.ts) saves them to stats/summary and this
 * only reads that one document.
 */
import { countDocs, getDoc, type FirestoreEnv } from "./firestore";

export interface Stats {
  exports: number;
  shared: number;
  rolls: number;
  visits: number;
  /** From the monthly summary; null until the job has run once. */
  countries: number | null;
  city: { name: string; country: string; times: number } | null;
  /** When the monthly summary was made. */
  summaryAt: string | null;
}

export async function loadStats(env: FirestoreEnv): Promise<Stats> {
  const [exports, shared, rolls, visits, summary] = await Promise.all([
    countDocs(env, "events", { name: "export" }),
    countDocs(env, "events", { in_gallery: true, approved: true }),
    countDocs(env, "events", { name: "randomise" }),
    countDocs(env, "events", { name: "visit" }),
    getDoc(env, "stats/summary"),
  ]);
  const s = summary?.data ?? {};
  return {
    exports,
    shared,
    rolls,
    visits,
    countries: typeof s.countries === "number" ? s.countries : null,
    city:
      typeof s.mostMappedCity === "string"
        ? { name: s.mostMappedCity, country: String(s.mostMappedCountry ?? ""), times: Number(s.mostMappedTimes ?? 0) }
        : null,
    summaryAt: typeof s.updatedAt === "string" ? s.updatedAt : null,
  };
}
