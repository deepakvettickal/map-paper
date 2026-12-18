// Styles are data: these catch a malformed style file before it reaches the picker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { StyleSpec } from "../src/config/types.ts";

const dir = "src/styles";
const index = readFileSync(`${dir}/index.ts`, "utf8");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const PATTERN_LAYERS = ["water", "green", "forest", "buildings", "landuse"];
const PATTERN_TYPES = ["hatch", "cross", "lines", "dots", "stipple", "waves", "glyphs"];
const hex = /^#[0-9a-f]{6}$/i;

for (const f of files) {
  const spec = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as StyleSpec & { textPanel?: unknown };
  test(`${f} is a valid style`, () => {
    assert.equal(`${spec.id}.json`, f, "id matches the file name");
    assert.ok(index.includes(`"./${f}"`), "listed in styles/index.ts");
    for (const [k, v] of Object.entries(spec.colors)) {
      for (const c of Array.isArray(v) ? v : [v]) assert.match(c, hex, `colors.${k}`);
    }
    assert.ok(spec.colors.buildings.length > 0);
    assert.equal(spec.textPanel, undefined, "the text panel is a user setting, not a style field");
    for (const [layer, p] of Object.entries(spec.patterns ?? {})) {
      assert.ok(PATTERN_LAYERS.includes(layer), `pattern layer ${layer}`);
      assert.ok(PATTERN_TYPES.includes(p.type), `pattern type ${p.type}`);
      assert.ok(p.spacing > 0);
      if (p.type === "glyphs") assert.ok(p.chars?.trim(), "a glyph pattern needs characters");
    }
    if (spec.grid) assert.ok(spec.grid.spacing > 0 && spec.grid.opacity > 0 && spec.grid.opacity <= 1);
  });
}
