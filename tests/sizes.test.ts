import { test } from "node:test";
import assert from "node:assert/strict";
import { FORMATS, SIZES } from "../src/config/sizes.ts";

test("MacBook format contains native resolutions for current Air and Pro models", () => {
  const macbook = SIZES.filter((size) => size.format === "macbook");
  assert.equal(FORMATS.some((format) => format.id === "macbook"), true);
  assert.deepEqual(
    macbook.map(({ label, width, height }) => [label, width, height]),
    [
      ["Air 13″", 2560, 1664],
      ["Air 15″", 2880, 1864],
      ["Pro 14″", 3024, 1964],
      ["Pro 16″", 3456, 2234],
    ],
  );
});

test("MacBook Pro 14 has the model-based preset ID", () => {
  assert.equal(SIZES.find((size) => size.label === "Pro 14″")?.id, "macbook-pro-14");
});

test("Surface Go is available in the existing Laptop 3:2 format", () => {
  assert.deepEqual(
    SIZES.find((size) => size.id === "surface-go"),
    {
      id: "surface-go",
      format: "3x2",
      label: "Surface Go",
      width: 1920,
      height: 1280,
      unit: "px",
    },
  );
});
