import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePreset, toPreset, type PresetSource } from "../src/config/preset.ts";

const defaultPresetV1 = readFileSync(
  new URL("../src/config/default-preset.json", import.meta.url),
  "utf8",
);
const defaultPreset = parsePreset(defaultPresetV1);

function presetSource(notchContour: boolean): PresetSource {
  return {
    spec: defaultPreset.spec,
    view: defaultPreset.view,
    title: defaultPreset.text.title,
    subtitle: defaultPreset.text.subtitle,
    showText: defaultPreset.text.show,
    textPanel: defaultPreset.text.panel ?? false,
    textScale: defaultPreset.text.scale,
    showCoords: defaultPreset.text.coords,
    showLabels: defaultPreset.map.labels,
    border: defaultPreset.border.type,
    borderScale: defaultPreset.border.scale,
    fxOn: defaultPreset.effects.on,
    fxAmount: defaultPreset.effects.amount,
    sizeId: defaultPreset.output.sizeId,
    dpi: defaultPreset.output.dpi,
    notchContour,
    highlights: defaultPreset.highlights ?? [],
  };
}

test("new presets save the notch setting as version 2", () => {
  const preset = toPreset(presetSource(true));

  assert.equal(preset.version, 2);
  assert.equal(preset.output.notchContour, true);
});

test("version 1 presets migrate with the notch off", () => {
  const legacyPreset = parsePreset(defaultPresetV1);

  assert.equal(legacyPreset.version, 2);
  assert.equal(legacyPreset.output.notchContour, false);
});

test("version 2 presets preserve the saved notch setting", () => {
  for (const notchContour of [true, false]) {
    const value = {
      ...defaultPreset,
      version: 2,
      output: { ...defaultPreset.output, notchContour },
    };

    const preset = parsePreset(JSON.stringify(value));

    assert.equal(preset.version, 2);
    assert.equal(preset.output.notchContour, notchContour);
  }
});

test("malformed version 2 notch values default to off", () => {
  const value = {
    ...defaultPreset,
    output: { ...defaultPreset.output, notchContour: "false" },
  };

  const preset = parsePreset(JSON.stringify(value));

  assert.equal(preset.output.notchContour, false);
});

test("unsupported preset versions are rejected", () => {
  const value = { ...defaultPreset, version: 3 };

  assert.throws(() => parsePreset(JSON.stringify(value)), /Unsupported preset version: 3/);
});
