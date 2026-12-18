// Saved configs: the grid and text panel settings survive a save and load.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePreset, toPreset, type PresetSource } from "../src/config/preset.ts";
import type { StyleSpec } from "../src/config/types.ts";

const spec = JSON.parse(readFileSync("src/styles/ascii-art.json", "utf8")) as StyleSpec;
const source: PresetSource = {
  spec,
  view: { center: [5.36, 43.29], zoom: 14.9, bearing: 0 },
  title: "Marseille",
  subtitle: "France",
  showText: true,
  textPanel: true,
  textScale: 0.6,
  showCoords: false,
  showLabels: false,
  border: "ticks",
  borderScale: 1,
  grid: true,
  gridScale: 1.5,
  fxOn: true,
  fxAmount: 0.5,
  sizeId: "desktop",
  dpi: 300,
  highlights: [],
};

test("grid and text panel round-trip through a saved file", () => {
  const p = parsePreset(JSON.stringify(toPreset(source)));
  assert.deepEqual(p.grid, { on: true, scale: 1.5 });
  assert.equal(p.text.panel, true);
});

test("older files without the new fields still load", () => {
  const old = toPreset(source) as Partial<ReturnType<typeof toPreset>>;
  delete old.grid;
  delete old.text!.panel;
  const p = parsePreset(JSON.stringify(old));
  assert.equal(p.grid, undefined);
  assert.equal(p.text.panel, undefined);
});
