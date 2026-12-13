import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearMacbookNotchArea,
  drawMacbookNotchContour,
  drawMacbookNotchFrame,
  macbookNotchBounds,
  macbookNotchClipPath,
  macbookNotchContourBounds,
  macbookNotchContourWidth,
  clearMacbookNotchTopRule,
} from "../src/poster/macbookNotch.ts";

const models = [
  ["macbook-air-13", 2560, 1664, 0.1311, 0.036],
  ["macbook-air-15", 2880, 1864, 0.12236, 0.03375],
  ["macbook-pro-14", 3024, 1964, 0.12236, 0.0315],
  ["macbook-pro-16", 3456, 2234, 0.10925, 0.02925],
] as const;

test("notch bounds are centered and scaled for each MacBook export size", () => {
  for (const [model, width, height, notchWidth, notchHeight] of models) {
    const bounds = macbookNotchBounds(model, width, height);
    assert.ok(bounds, `${model} should have notch bounds`);
    assert.equal(bounds.x + bounds.width / 2, width / 2);
    assert.equal(bounds.y, 0);
    assert.equal(Number((bounds.width / width).toFixed(5)), notchWidth);
    assert.equal(Number((bounds.height / height).toFixed(5)), notchHeight);
    assert.ok(bounds.y >= 0);
    assert.ok(bounds.y + bounds.height < height);
    const contour = macbookNotchContourBounds(model, width, height);
    assert.ok(contour);
    const sideMargin = Math.min(width, height) * 0.0039;
    const bottomMargin = Math.min(width, height) * 0.005;
    assert.ok(Math.abs(contour.x - bounds.x + sideMargin) < 1e-6);
    assert.ok(Math.abs(contour.width - bounds.width - 2 * sideMargin) < 1e-6);
    assert.ok(Math.abs(contour.height - bounds.height - bottomMargin) < 1e-6);
  }
});

test("notchless and non-MacBook sizes draw no contour", () => {
  let beginPaths = 0;
  const ctx = {
    save() {},
    restore() {},
    beginPath() { beginPaths += 1; },
  } as unknown as CanvasRenderingContext2D;

  drawMacbookNotchContour(ctx, 3024, 1964, "macbook-pro-14", "#000", 0, false);
  drawMacbookNotchContour(ctx, 1920, 1280, "surface-go", "#000", 0);
  assert.equal(beginPaths, 0);
});

test("notch contour starts below the top border in the outer border color", () => {
  const calls: string[] = [];
  const strokeColors: string[] = [];
  const curves: number[][] = [];
  let firstX = 0;
  let firstY = 0;
  let lastX = 0;
  let lastY = 0;
  const ctx = {
    save() {},
    restore() {},
    beginPath() { calls.push("begin"); },
    moveTo(x: number, y: number) {
      calls.push("move");
      firstX = x;
      firstY = y;
    },
    lineTo(x: number, y: number) {
      calls.push("line");
      lastX = x;
      lastY = y;
    },
    quadraticCurveTo(...points: number[]) {
      calls.push("curve");
      curves.push(points);
    },
    stroke() {
      calls.push("stroke");
      strokeColors.push(String(this.strokeStyle));
    },
  } as unknown as CanvasRenderingContext2D;

  const contour = macbookNotchContourBounds("macbook-pro-14", 3024, 1964)!;
  drawMacbookNotchContour(ctx, 3024, 1964, "macbook-pro-14", "#000", 8);
  assert.deepEqual(calls, [
    "begin",
    "move",
    "line",
    "curve",
    "line",
    "curve",
    "line",
    "stroke",
  ]);
  assert.deepEqual(strokeColors, ["#000"]);
  assert.equal(firstX, contour.x);
  assert.equal(lastX, contour.x + contour.width);
  assert.equal(firstY, 8);
  assert.equal(lastY, 8);

  const cutout = macbookNotchBounds("macbook-pro-14", 3024, 1964)!;
  const radius = cutout.height * 0.3 + 1964 * 0.0015;
  const right = contour.x + contour.width;
  const curvePoints = [
    [contour.x, contour.height, cutout.x + radius, contour.height],
    [right, contour.height, right, cutout.height - radius],
  ];
  assert.deepEqual(
    curves.map((curve) => curve.map((value) => value.toFixed(6))),
    curvePoints.map((curve) => curve.map((value) => value.toFixed(6))),
  );
});

test("the frame band stays opaque until the final cutout", () => {
  const fills: string[] = [];
  const strokes: string[] = [];
  let lowestPoint = 0;
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    globalCompositeOperation: "source-over",
    save() {},
    restore() { this.globalCompositeOperation = "source-over"; },
    beginPath() {},
    moveTo() {},
    lineTo(_x: number, y: number) {
      lowestPoint = Math.max(lowestPoint, y);
    },
    quadraticCurveTo() {},
    closePath() {},
    clearRect() {},
    fill() {
      fills.push(this.globalCompositeOperation === "source-over"
        ? this.fillStyle
        : this.globalCompositeOperation);
    },
    stroke() { strokes.push(this.strokeStyle); },
  } as unknown as CanvasRenderingContext2D;

  drawMacbookNotchFrame(ctx, 3024, 1964, "macbook-pro-14", 80, {
    frame: "#B5463A",
    text: "#2F2A28",
  });

  assert.deepEqual(fills, ["#B5463A"]);
  assert.deepEqual(strokes, ["#2F2A28"]);
  assert.ok(lowestPoint > 80, "the frame band must extend below the top rule");
});

test("notch cutout clears the map area with alpha", () => {
  const operations: string[] = [];
  const ctx = {
    globalCompositeOperation: "source-over",
    save() {},
    restore() {},
    beginPath() { operations.push("begin"); },
    moveTo() { operations.push("move"); },
    lineTo() { operations.push("line"); },
    quadraticCurveTo() { operations.push("curve"); },
    closePath() { operations.push("close"); },
    fill() { operations.push(this.globalCompositeOperation); },
  } as unknown as CanvasRenderingContext2D;

  clearMacbookNotchArea(ctx, 3024, 1964, "macbook-pro-14");
  assert.ok(operations.includes("destination-out"));
});

test("top border clearing spans the outer contour and only its rule", () => {
  let cleared: number[] = [];
  let compositeOperation = "source-over";
  let savedOperation = compositeOperation;
  const ctx = {
    save() { savedOperation = compositeOperation; },
    restore() { compositeOperation = savedOperation; },
    set globalCompositeOperation(value: string) { compositeOperation = value; },
    get globalCompositeOperation() { return compositeOperation; },
    clearRect(...args: number[]) { cleared = args; },
  } as unknown as CanvasRenderingContext2D;
  const width = 3024;
  const height = 1964;
  const contour = macbookNotchContourBounds(
    "macbook-pro-14", width, height, true, 52,
  )!;

  clearMacbookNotchTopRule(ctx, width, height, "macbook-pro-14", 52, 3);

  assert.equal(compositeOperation, "source-over");
  assert.deepEqual(cleared, [contour.x, 50.5, contour.width, 3]);
});

test("notch clip path keeps the map outside the notch indentation", () => {
  const path = macbookNotchClipPath("macbook-pro-14", 3024, 1964);
  assert.ok(path?.startsWith('path("M 0 0 H '));
  assert.ok(path?.endsWith('V 1964 H 0 Z")'));
});
