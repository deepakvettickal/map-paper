// The grid checkbox: null follows the style, and any style can turn one on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { activeGrid } from "../src/poster/grid.ts";
import type { StyleSpec } from "../src/config/types.ts";

const style = (id: string) => JSON.parse(readFileSync(`src/styles/${id}.json`, "utf8")) as StyleSpec;
const plain = style("nordic");
const gridded = style("shoreline");

test("follows the style when the user has not chosen", () => {
  assert.equal(activeGrid({ spec: plain, grid: null, gridScale: 1 }), null);
  assert.deepEqual(activeGrid({ spec: gridded, grid: null, gridScale: 1 }), gridded.grid);
});

test("the user's choice overrides the style", () => {
  assert.equal(activeGrid({ spec: gridded, grid: false, gridScale: 1 }), null);
  const g = activeGrid({ spec: plain, grid: true, gridScale: 1 });
  assert.ok(g);
  assert.equal(g.color, plain.colors.text, "a style without a grid draws one in its text colour");
});

test("grid size scales the spacing", () => {
  const g = activeGrid({ spec: gridded, grid: null, gridScale: 0.5 });
  assert.equal(g?.spacing, gridded.grid!.spacing * 0.5);
});
