// Builds the README gallery: one JPEG per style at 1920x1080.
// Usage: node scripts/gallery.mjs [styleId…]   (dev server must be running)
// With no ids it rebuilds every image. A saved config at docs/gallery/presets/<id>.json,
// when there is one, replaces the style's own default view, text and border.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { STYLE_IDS } from "./style-ids.mjs";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
// Desktop-4K shape for every image; the place comes from each style's own default view.
const VIEW = "&size=desktop";
const OUT = "docs/gallery";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  // The sidebar takes 300px and the poster gets a 32px gutter: this leaves a
  // 640x360 CSS poster, so deviceScaleFactor 3 writes exactly 1920x1080.
  defaultViewport: { width: 1004, height: 424, deviceScaleFactor: 3 },
});

const only = process.argv.slice(2);
for (const id of only.length ? only : STYLE_IDS) {
  const p = await browser.newPage();
  const presetFile = `${OUT}/presets/${id}.json`;
  const preset = existsSync(presetFile) ? JSON.parse(readFileSync(presetFile, "utf8")) : null;
  // Render a saved config at the poster size it was saved from: patterns are drawn in CSS
  // px, so a smaller poster would show them larger relative to the map.
  if (preset?.frame) {
    const { width, height } = preset.frame;
    await p.setViewport({ width: width + 364, height: height + 64, deviceScaleFactor: 1920 / width });
  }
  await p.goto(`http://localhost:5173/?style=${id}${VIEW}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (preset) {
    await p.waitForFunction(() => window.__store && window.__map, { timeout: 60000 });
    await p.evaluate((json) => window.__store.getState().applyPreset(JSON.parse(json)), JSON.stringify(preset));
    await new Promise((r) => setTimeout(r, 1500));
  }
  await p.waitForFunction(
    () => window.__map?.loaded() && window.__map.areTilesLoaded() && window.__map.queryRenderedFeatures().length > 50,
    { timeout: 60000, polling: 500 },
  );
  await p.evaluate(() => document.fonts.ready);
  await p.addStyleTag({ content: ".map-hint { display: none !important; }" });
  await new Promise((r) => setTimeout(r, 900));
  const el = await p.$(".poster");
  await el.screenshot({ path: `${OUT}/${id}.jpg`, type: "jpeg", quality: 92 });
  await p.close();
  console.log("saved", id);
}
await browser.close();
console.log(readdirSync(OUT).filter((f) => f.endsWith(".jpg")).length, "gallery images");
