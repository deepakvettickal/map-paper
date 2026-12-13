// The gallery upload is the only public write path; these pin down what it refuses.
// Run with `npm test` (Node 23+ runs TypeScript directly).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSubmission, LIMITS, MAX_THUMB } from "../functions/_lib/submission.ts";

const webp = (size = 64) => {
  const b = new Uint8Array(size);
  b.set(new TextEncoder().encode("RIFF"), 0);
  b.set(new TextEncoder().encode("WEBP"), 8);
  return new File([b], "thumb.webp", { type: "image/webp" });
};
const preset = { app: "map-paper", version: 1, spec: { id: "nolli" }, view: { center: [12.5, 41.9], zoom: 14 }, text: { title: "Rome" } };
const form = (meta: unknown, thumb: File | null = webp()) => {
  const f = new FormData();
  f.set("meta", typeof meta === "string" ? meta : JSON.stringify(meta));
  if (thumb) f.set("thumb", thumb);
  return f;
};

test("accepts a real submission and trims the text to its limits", async () => {
  const r = await parseSubmission(form({ styleName: "  Gilded  ", author: "x".repeat(99), comment: "hi", session: "s1", preset }));
  assert.ok(r.ok);
  assert.equal(r.sub.styleName, "Gilded");
  assert.equal(r.sub.author.length, LIMITS.author);
  assert.equal(r.sub.session, "s1");
});

test("accepts version 2 presets with notch state", async () => {
  const presetV2 = {
    ...preset,
    version: 2,
    output: { sizeId: "macbook-pro-14", dpi: 300, notchContour: true },
  };
  const result = await parseSubmission(form({ styleName: "MacBook", preset: presetV2 }));

  assert.ok(result.ok);
  assert.equal(result.sub.preset.version, 2);
});

test("refuses a picture that is not WebP", async () => {
  const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])], "x.png");
  const r = await parseSubmission(form({ styleName: "A", preset }, png));
  assert.deepEqual(r.ok ? null : r.status, 400);
});

test("refuses a missing or oversized thumbnail", async () => {
  const none = await parseSubmission(form({ styleName: "A", preset }, null));
  assert.equal(none.ok ? null : none.status, 400);
  const big = await parseSubmission(form({ styleName: "A", preset }, webp(MAX_THUMB + 1)));
  assert.equal(big.ok ? null : big.status, 413);
});

test("refuses a blank name, bad JSON and anything that is not a map-paper poster", async () => {
  for (const meta of [{ styleName: "   ", preset }, "{not json", "null", { styleName: "A", preset: { ...preset, app: "other" } }, { styleName: "A" }]) {
    const r = await parseSubmission(form(meta));
    assert.equal(r.ok, false, JSON.stringify(meta));
  }
});

test("accepts a config with large highlights, refuses one past the limit", async () => {
  const big = (n: number) => {
    const points = Array.from({ length: n }, (_, i) => [-0.1 - i / 1e6, 51.5 + i / 1e7]);
    return form({ styleName: "Hyde Park", preset: { ...preset, highlights: [{ shapes: [{ kind: "area", points }] }] } });
  };
  assert.equal((await parseSubmission(big(4000))).ok, true); // ~130 KB, like a big park
  const r = await parseSubmission(big(20000));
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 413);
});
