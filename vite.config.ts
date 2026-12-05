import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { loadStats } from "./functions/_lib/stats";
import base from "./src/config/default-preset.json";
import nolli from "./src/styles/nolli.json";
import starry from "./src/styles/starry-night.json";
import neon from "./src/styles/neon.json";
import blueprint from "./src/styles/blueprint.json";
import pastel from "./src/styles/pastel.json";
import synthwave from "./src/styles/synthwave.json";
import watercolor from "./src/styles/watercolor.json";
import cyanotype from "./src/styles/cyanotype.json";

/**
 * Development only: `vite` does not run the Cloudflare Pages Functions, so this
 * answers /api/gallery from memory with sample posters (each style at its own place).
 * Submissions are kept until the dev server restarts. Production uses
 * functions/api/gallery.ts and Firestore.
 */
function devGallery(): Plugin {
  const samples: [typeof nolli, string, string, string, string][] = [
    [nolli, "desktop", "Gilded Meridian", "InkyCartographer_311", "Rome in ink and stipple, like the 1748 plan."],
    [starry, "phone", "Swirling Quay", "QuietWanderer_822", ""],
    [neon, "desktop-1080p", "Midnight Tramline", "NeonFlaneur_154", "Shinjuku after the last train."],
    [blueprint, "square", "Cobalt Grid", "", "Le Corbusier's city as a drafting sheet."],
    [pastel, "a4", "Sunlit Harbour", "PastelNavigator_407", ""],
    [synthwave, "desktop", "Velvet Boulevard", "RetroPathfinder_903", "Santa Monica, but it's 1986."],
    [watercolor, "phone", "Misty Waterfront", "", "Kochi's backwaters, washed in."],
    [cyanotype, "desktop", "Tidal Canal", "SaltedSurveyor_266", ""],
  ];
  const day = 86_400_000;
  const items = samples.map(([spec, sizeId, styleName, author, comment], i) => {
    const v = spec.defaultView!;
    return {
      id: `sample-${spec.id}`,
      styleName,
      author,
      comment,
      createdAt: new Date(Date.now() - (i + 1) * 1.7 * day).toISOString(),
      preset: {
        ...base,
        spec,
        view: { center: v.center, zoom: v.zoom, bearing: 0 },
        text: { ...base.text, title: v.title, subtitle: v.subtitle },
        border: { type: null, scale: 0.6 },
        effects: { on: true, amount: 0.5 },
        output: { sizeId, dpi: 300 },
      },
    };
  });

  // Uploaded images, by the same keys the R2 bucket would use.
  const images = new Map<string, { type: string; data: Buffer }>();

  return {
    name: "dev-gallery",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/stats", async (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(await devStats()));
      });
      server.middlewares.use("/api/gallery-image/", (req, res) => {
        const img = images.get(decodeURIComponent((req.url ?? "").replace(/^\//, "")));
        if (!img) return res.writeHead(404).end();
        res.setHeader("content-type", img.type);
        res.end(img.data);
      });
      server.middlewares.use("/api/gallery", (req, res, next) => {
        // Leave /api/gallery-image to its own handler.
        if (req.url && req.url !== "/" && !req.url.startsWith("/?")) return next();
        if (req.method === "GET") {
          res.setHeader("content-type", "application/json");
          return res.end(JSON.stringify({ items }));
        }
        if (req.method !== "POST") return res.writeHead(405).end();
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", async () => {
          // Node's fetch Request parses multipart, the same way the Pages Function does.
          const form = await new Request("http://dev/api/gallery", {
            method: "POST",
            headers: { "content-type": String(req.headers["content-type"]) },
            body: Buffer.concat(chunks),
          }).formData();
          const b = JSON.parse(String(form.get("meta")));
          if (!String(b.styleName ?? "").trim()) return res.writeHead(400).end("Give the style a name");
          const id = `local-${Date.now()}`;
          const keys: Record<string, string> = {};
          const f = form.get("thumb") as File | null;
          if (!f) return res.writeHead(400).end("The poster image is missing");
          keys.thumb = `gallery/${id}/thumb.webp`;
          images.set(keys.thumb, { type: f.type, data: Buffer.from(await f.arrayBuffer()) });
          const item = {
            id,
            styleName: String(b.styleName).trim().slice(0, 60),
            author: String(b.author ?? "").trim().slice(0, 40),
            comment: String(b.comment ?? "").trim().slice(0, 280),
            createdAt: new Date().toISOString(),
            preset: b.preset,
            thumbUrl: `/api/gallery-image/${keys.thumb}`,
          };
          items.unshift(item);
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(item));
        });
      });
    },
  };
}

/**
 * Footer totals on localhost. With DEV_FIRESTORE_PROJECT set, they are read from that
 * Firestore with the developer's own `gcloud` login (read-only: counts and one
 * document), using the same code as /api/stats. Otherwise they are made up.
 */
let token: { value: string; at: number } | null = null;
async function devStats() {
  const project = process.env.DEV_FIRESTORE_PROJECT;
  if (!project) {
    return {
      exports: 418, shared: 9, rolls: 1523, visits: 1302, countries: 60,
      city: { name: "London", country: "United Kingdom", times: 14 }, summaryAt: new Date().toISOString(),
    };
  }
  // gcloud tokens last an hour; mint a fresh one every 45 minutes.
  if (!token || Date.now() - token.at > 45 * 60_000) {
    token = { value: execSync("gcloud auth print-access-token").toString().trim(), at: Date.now() };
  }
  return loadStats({ FIREBASE_PROJECT_ID: project, FIREBASE_ACCESS_TOKEN: token.value, FIREBASE_CLIENT_EMAIL: "", FIREBASE_PRIVATE_KEY: "" });
}

export default defineConfig({ plugins: [react(), devGallery()] });
