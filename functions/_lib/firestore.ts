/**
 * Minimal Firestore REST client for the Pages Functions and the admin scripts.
 * Authenticates as the service account, so it bypasses firestore.rules, which deny
 * every browser. Plain TypeScript with no Workers-only APIs, so Node can run it too.
 */
import { SignJWT, importPKCS8 } from "jose";

export interface FirestoreEnv {
  /** Service account email, e.g. telemetry@project.iam.gserviceaccount.com */
  FIREBASE_CLIENT_EMAIL: string;
  /** Service account private key (PEM, with real or escaped newlines). */
  FIREBASE_PRIVATE_KEY: string;
  FIREBASE_PROJECT_ID: string;
  /**
   * A ready-made access token, used instead of the service account when set. Scripts on
   * a developer's machine pass `gcloud auth print-access-token`, so no key file is needed.
   */
  FIREBASE_ACCESS_TOKEN?: string;
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Doc = { [k: string]: Json };
export type FsValue = Record<string, unknown>;

const TOKEN_TTL = 3000; // seconds; Google caps access tokens at an hour
let cachedToken: { token: string; expires: number } | null = null;

/** Mints (and briefly caches) a Google access token from the service account. */
export async function accessToken(env: FirestoreEnv): Promise<string> {
  if (env.FIREBASE_ACCESS_TOKEN) return env.FIREBASE_ACCESS_TOKEN;
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expires > now + 60) return cachedToken.token;

  const key = await importPKCS8(env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/datastore" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(env.FIREBASE_CLIENT_EMAIL)
    .setSubject(env.FIREBASE_CLIENT_EMAIL)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + TOKEN_TTL)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expires: now + json.expires_in };
  return json.access_token;
}

// Firestore cannot store an array directly inside an array, and highlight points are
// [[lng, lat], …]. Inner arrays are wrapped in a one-key map and unwrapped on read.
const NESTED = "__array";

/** Plain JSON to Firestore's typed values. */
export function toFirestore(value: unknown, inArray = false): FsValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    const arr = { arrayValue: { values: value.map((v) => toFirestore(v, true)) } };
    return inArray ? { mapValue: { fields: { [NESTED]: arr } } } : arr;
  }
  if (typeof value === "object") {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestore(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

/** Firestore's typed values back to plain JSON. */
export function fromFirestore(v: FsValue): Json {
  if ("stringValue" in v) return v.stringValue as string;
  if ("booleanValue" in v) return v.booleanValue as boolean;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue as number;
  if ("timestampValue" in v) return v.timestampValue as string;
  if ("arrayValue" in v) {
    const values = ((v.arrayValue as { values?: FsValue[] }).values ?? []) as FsValue[];
    return values.map(fromFirestore);
  }
  if ("mapValue" in v) {
    const fields = ((v.mapValue as { fields?: Record<string, FsValue> }).fields ?? {}) as Record<string, FsValue>;
    const keys = Object.keys(fields);
    if (keys.length === 1 && keys[0] === NESTED) return fromFirestore(fields[NESTED]);
    return Object.fromEntries(keys.map((k) => [k, fromFirestore(fields[k])]));
  }
  return null;
}

function base(env: FirestoreEnv) {
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}

type RawDoc = { name: string; fields?: Record<string, FsValue> };

async function call<T>(env: FirestoreEnv, url: string, init: RequestInit): Promise<T> {
  const token = await accessToken(env);
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  if (!res.ok) throw new Error(`firestore ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

/** A document's id plus its fields as plain JSON. */
export interface StoredDoc {
  id: string;
  /** Full resource name, needed to update it. */
  name: string;
  data: Doc;
}

function decodeDoc(d: RawDoc): StoredDoc {
  return {
    id: d.name.split("/").pop()!,
    name: d.name,
    data: Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, fromFirestore(v)])) as Doc,
  };
}

export async function createDoc(env: FirestoreEnv, collection: string, data: Doc): Promise<StoredDoc> {
  const fields = (toFirestore(data) as { mapValue: { fields: unknown } }).mapValue.fields;
  const d = await call<RawDoc>(env, `${base(env)}/${collection}`, { method: "POST", body: JSON.stringify({ fields }) });
  return decodeDoc(d);
}

/** Sets only the named top-level fields, leaving the rest of the document alone. */
export async function patchDoc(env: FirestoreEnv, name: string, data: Doc): Promise<StoredDoc> {
  const fields = (toFirestore(data) as { mapValue: { fields: unknown } }).mapValue.fields;
  const mask = Object.keys(data)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");
  const d = await call<RawDoc>(env, `https://firestore.googleapis.com/v1/${name}?${mask}`, {
    method: "PATCH",
    body: JSON.stringify({ fields }),
  });
  return decodeDoc(d);
}

/** A Firestore filter requiring every field in `where` to equal its value. */
function whereClause(where: Record<string, string | boolean>) {
  const filters = Object.entries(where).map(([k, v]) => ({
    fieldFilter: { field: { fieldPath: k }, op: "EQUAL", value: toFirestore(v) },
  }));
  return filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } };
}

/**
 * Documents in `collection` whose fields equal every value in `where`, optionally
 * sorted. Sorting on another field needs a composite index in Firestore.
 */
export async function findDocs(
  env: FirestoreEnv,
  collection: string,
  where: Record<string, string | boolean>,
  limit = 300,
  orderBy?: { field: string; direction: "ASCENDING" | "DESCENDING" },
): Promise<StoredDoc[]> {
  const rows = (await call<{ document?: RawDoc }[]>(env, `${base(env)}:runQuery`, {
    method: "POST",
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: whereClause(where),
        ...(orderBy ? { orderBy: [{ field: { fieldPath: orderBy.field }, direction: orderBy.direction }] } : {}),
        limit,
      },
    }),
  }));
  return rows.filter((r) => r.document).map((r) => decodeDoc(r.document!));
}

/**
 * How many documents in `collection` match `where`, using Firestore's count
 * aggregation, which bills one read per thousand matches rather than one per document.
 */
export async function countDocs(env: FirestoreEnv, collection: string, where: Record<string, string | boolean>): Promise<number> {
  const rows = await call<{ result?: { aggregateFields?: { n?: FsValue } } }[]>(env, `${base(env)}:runAggregationQuery`, {
    method: "POST",
    body: JSON.stringify({
      structuredAggregationQuery: {
        structuredQuery: {
          from: [{ collectionId: collection }],
          where: whereClause(where),
        },
        aggregations: [{ alias: "n", count: {} }],
      },
    }),
  });
  const n = rows[0]?.result?.aggregateFields?.n;
  return n ? Number(fromFirestore(n)) : 0;
}

/** One document by its path within the database, e.g. "stats/summary"; null when missing. */
export async function getDoc(env: FirestoreEnv, path: string): Promise<StoredDoc | null> {
  try {
    return decodeDoc(await call<RawDoc>(env, `${base(env)}/${path}`, { method: "GET" }));
  } catch (e) {
    if (String((e as Error).message).startsWith("firestore 404")) return null;
    throw e;
  }
}

/** Creates or replaces the document at `path`, e.g. "stats/summary". */
export async function setDoc(env: FirestoreEnv, path: string, data: Doc): Promise<StoredDoc> {
  const fields = (toFirestore(data) as { mapValue: { fields: unknown } }).mapValue.fields;
  return decodeDoc(await call<RawDoc>(env, `${base(env)}/${path}`, { method: "PATCH", body: JSON.stringify({ fields }) }));
}

/**
 * Every document in `collection` matching `where`, read in pages of `page`, keeping only
 * the listed top-level `fields` to cut the transfer. For batch jobs, not page loads:
 * it costs one read per document.
 */
export async function scanDocs(
  env: FirestoreEnv,
  collection: string,
  where: Record<string, string | boolean>,
  fields: string[],
  page = 500,
): Promise<StoredDoc[]> {
  const out: StoredDoc[] = [];
  let after: string | null = null;
  for (;;) {
    const rows: { document?: RawDoc }[] = await call<{ document?: RawDoc }[]>(env, `${base(env)}:runQuery`, {
      method: "POST",
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collection }],
          where: whereClause(where),
          select: { fields: fields.map((f) => ({ fieldPath: f })) },
          orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
          ...(after ? { startAt: { values: [{ referenceValue: after }], before: false } } : {}),
          limit: page,
        },
      }),
    });
    const docs = rows.filter((r) => r.document).map((r) => r.document!);
    out.push(...docs.map(decodeDoc));
    if (docs.length < page) return out;
    after = docs[docs.length - 1].name;
  }
}
