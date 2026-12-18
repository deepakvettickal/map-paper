import { useEffect, useMemo, useRef, useState } from "react";
import { activeBorder, activeEffects, activeGrid, formatCoords, usePoster } from "../store";
import { ThemeButton } from "./ThemeButton";
import { GitHubLink } from "./GitHubLink";
import { useSheet } from "./useSheet";
import { fill } from "./range";
import { HighlightSection } from "./HighlightSection";
import { IS_PHONE } from "../config/device";
import { parsePreset, presetFilename, toPreset } from "../config/preset";
import { telemetry } from "../services/telemetry";
import { BORDERS, BORDER_LABELS } from "../poster/borders";
import { hasEffects } from "../engine/effects";
import { derivedColors } from "../engine/buildMapStyle";
import { STYLES } from "../styles";
import { FORMATS, SIZES, pixelSize } from "../config/sizes";
import { FONTS } from "../config/fonts";
import { searchPlaces, reverseGeocode, type Place } from "../services/geocode";
import { downloadBlob, renderPoster } from "../engine/exportPng";
import { previewSize } from "../poster/Poster";
import type { StyleSpec } from "../config/types";
import { hexToOklch } from "../engine/color";

const COLOR_LABELS: [keyof StyleSpec["colors"], string][] = [
  ["land", "Land"],
  ["water", "Water"],
  ["waterDots", "Water dots"],
  ["green", "Parks & grass"],
  ["forest", "Forest"],
  ["sand", "Sand"],
  ["road", "Roads"],
  ["roadCasing", "Road casing"],
  ["outline", "Outlines"],
  ["rail", "Rail"],
  ["frame", "Frame"],
  ["text", "Text"],
];

const EXTRA_LABELS: [keyof StyleSpec["colors"], string][] = [
  ["landuse", "Built-up areas"],
  ["waterway", "Rivers & canals"],
  ["aeroway", "Airports"],
  ["transit", "Tram & subway"],
];

const PATTERN_LABELS: Record<string, string> = {
  water: "Water ink",
  green: "Parks ink",
  forest: "Forest ink",
  buildings: "Buildings ink",
  landuse: "Built-up ink",
};

/**
 * A gradient for the headline buttons from the style's own palette: four of its six
 * most colourful entries, in random order, looped so the hover shimmer wraps seamlessly.
 */
function buttonGradient(colors: StyleSpec["colors"]) {
  const all = [...new Set(Object.values(colors).flat().filter((v): v is string => typeof v === "string"))];
  const vivid = all.sort((a, b) => hexToOklch(b).c - hexToOklch(a).c).slice(0, 6);
  const picks = vivid.sort(() => Math.random() - 0.5).slice(0, 4);
  return `linear-gradient(100deg, ${[...picks, picks[0]].join(", ")})`;
}

/**
 * A sidebar section whose title toggles it open and closed. Only the sections most
 * people need start expanded, so the panel opens short.
 */
/** On switching format, the size in it whose width is closest to the current one. */
function nearestIn(format: string, width: number) {
  const sizes = SIZES.filter((z) => z.format === format);
  return sizes.reduce((best, z) => (Math.abs(pixelSize(z, 300).width - width) < Math.abs(pixelSize(best, 300).width - width) ? z : best)).id;
}

function Section({ title, open: initial = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className={open ? undefined : "collapsed"}>
      <h2>
        <button type="button" className="section-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {title}
          <span className="chevron" aria-hidden="true" />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

function LocationSearch() {
  const jumpTo = usePoster((s) => s.jumpTo);
  const set = usePoster((s) => s.set);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(query, ctrl.signal)
        .then((r) => {
          setResults(r);
          setError(null);
        })
        .catch((e) => e.name !== "AbortError" && setError(String(e.message ?? e)));
    }, 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const choose = (p: Place) => {
    jumpTo(p.center, 15);
    const parts = p.displayName.split(",").map((s) => s.trim());
    set({ title: p.name, subtitle: parts.length > 1 ? `${parts[1]}, ${parts[parts.length - 1]}` : "" });
    setQuery("");
    setResults([]);
  };

  // Point the poster at the visitor's own location, and name it if we can.
  const locate = () => {
    if (!navigator.geolocation) {
      setError("Location isn't available in this browser.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { longitude, latitude } = pos.coords;
        jumpTo([longitude, latitude], 15);
        try {
          const p = await reverseGeocode(longitude, latitude);
          if (p) {
            const parts = p.displayName.split(",").map((s) => s.trim());
            set({ title: p.name, subtitle: parts.length > 1 ? `${parts[1]}, ${parts[parts.length - 1]}` : "" });
          }
        } catch {
          // The map already moved; a missing name is not worth surfacing.
        }
        setLocating(false);
      },
      (err) => {
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied."
            : "Couldn't get your location.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="search">
      <input
        placeholder="Search a place…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button type="button" className="locate" onClick={locate} disabled={locating}>
        {locating ? "Locating…" : "📍 Use my location"}
      </button>
      {error && <div className="hint error">{error}</div>}
      {results.length > 0 && (
        <ul className="results">
          {results.map((p) => (
            <li key={p.displayName} onClick={() => choose(p)}>
              <strong>{p.name}</strong>
              <span>{p.displayName}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Sidebar() {
  const s = usePoster();
  const sheet = useSheet();
  const [status, setStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const size = SIZES.find((z) => z.id === s.sizeId)!;
  const derived = derivedColors(s.spec);
  const px = pixelSize(size, s.dpi);
  // Re-picked when the style changes or is randomised, not on every colour-picker drag.
  const gradient = useMemo(
    () => buttonGradient(s.spec.colors),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.spec.id, s.drift],
  );

  // Presets: the whole poster as JSON, so a look can be saved, shared and restored.
  const savePreset = () => {
    const preset = toPreset(s, previewSize);
    downloadBlob(
      new Blob([JSON.stringify(preset, null, 2)], { type: "application/json" }),
      presetFilename(preset),
    );
    telemetry.presetExport(s.spec.id);
    setStatus("Config saved");
  };

  const loadPreset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const preset = parsePreset(await file.text());
      s.applyPreset(preset);
      telemetry.presetImport(preset.spec.id);
      setStatus(`Loaded ${preset.spec.name}`);
    } catch (err) {
      setStatus((err as Error).message);
    }
  };

  const doExport = async () => {
    setStatus("Rendering…");
    try {
      const t0 = performance.now();
      const blob = await renderPoster({
        spec: s.spec,
        view: s.view,
        text: {
          title: s.title,
          subtitle: s.subtitle,
          coords: s.showCoords ? formatCoords(s.view.center) : null,
          show: s.showText,
          panel: s.textPanel,
          scale: s.textScale,
          border: activeBorder(s),
          borderScale: s.borderScale,
          grid: activeGrid(s),
        },
        previewWidth: previewSize.width,
        previewHeight: previewSize.height,
        ...px,
        fx: activeEffects(s),
        labels: s.showLabels,
        highlights: s.highlights,
      });
      const slug = (s.title || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      downloadBlob(blob, `${slug}-${s.spec.id}-${px.width}x${px.height}.png`);
      const ms = Math.round(performance.now() - t0);
      setStatus(`Done in ${(ms / 1000).toFixed(1)}s (${(blob.size / 1e6).toFixed(1)} MB)`);
      telemetry.export(toPreset(s, previewSize), { ms, bytes: blob.size, ...px });
    } catch (e) {
      setStatus(`Export failed: ${(e as Error).message}`);
    }
  };

  return (
    <aside
      ref={sheet.sheetRef}
      className={`sidebar${sheet.open ? " open" : ""}${sheet.touched ? "" : " hint-bounce"}`}
      style={{ "--btn-gradient": gradient } as React.CSSProperties}
    >
      <header className="brand" {...(IS_PHONE ? sheet.handle : {})}>
        {IS_PHONE && <span className="sheet-grip" aria-hidden="true" />}
        <h1>map-paper</h1>
        <div className="brand-actions">
          <GitHubLink />
          <ThemeButton />
        </div>
      </header>

      <Section title="Style" open>
        <select
          value={s.spec.id}
          onChange={(e) => s.setSpec(STYLES.find((st) => st.id === e.target.value)!)}
        >
          {STYLES.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
        <div className="hint">{s.spec.credit}</div>
        {s.drift && (
          <div className="drift">
            {s.drift.percent}% adrift from the original palette
            <span> · hue turned {s.drift.hue}° in OKLCH</span>
          </div>
        )}
        <button className="link" onClick={() => s.setSpec(STYLES.find((st) => st.id === s.spec.id)!)}>
          Reset colours
        </button>
      </Section>

      <Section title="Art renderer">
        {hasEffects(s.spec.effects) ? (
          <>
            <label className="check">
              <input type="checkbox" checked={s.fxOn} onChange={(e) => s.set({ fxOn: e.target.checked })} />
              Paper, grain &amp; ink effects
            </label>
            <label className="range">
              Strength
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={s.fxAmount}
                style={fill(s.fxAmount, 0, 2)}
                disabled={!s.fxOn}
                onChange={(e) => s.set({ fxAmount: Number(e.target.value) })}
              />
              <span>{Math.round(s.fxAmount * 100)}%</span>
            </label>
          </>
        ) : (
          <div className="hint">This style is intentionally clean and digital.</div>
        )}
      </Section>

      <Section title="Text">
        <label className="check">
          <input
            type="checkbox"
            checked={s.showText}
            onChange={(e) => s.set({ showText: e.target.checked })}
          />
          Show text
        </label>
        <input value={s.title} placeholder="Title" onChange={(e) => s.set({ title: e.target.value })} />
        <input
          value={s.subtitle}
          placeholder="Subtitle"
          onChange={(e) => s.set({ subtitle: e.target.value })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={s.showLabels}
            onChange={(e) => s.set({ showLabels: e.target.checked })}
          />
          Place names on map
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={s.textPanel}
            disabled={!s.showText}
            onChange={(e) => s.set({ textPanel: e.target.checked })}
          />
          Text panel inside border
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={s.showCoords}
            onChange={(e) => s.set({ showCoords: e.target.checked })}
          />
          Show coordinates
        </label>
        <label className="field">
          Title font
          <select value={s.spec.fonts.title} onChange={(e) => s.setFont("title", e.target.value)}>
            {FONTS.map((f) => (
              <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Detail font
          <select value={s.spec.fonts.subtitle} onChange={(e) => s.setFont("subtitle", e.target.value)}>
            {FONTS.map((f) => (
              <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <label className="range">
          Size
          <input
            type="range"
            min={0.4}
            max={2}
            step={0.05}
            value={s.textScale}
            style={fill(s.textScale, 0.4, 2)}
            disabled={!s.showText}
            onChange={(e) => s.set({ textScale: Number(e.target.value) })}
          />
          <span>{Math.round(s.textScale * 100)}%</span>
        </label>
      </Section>

      <Section title="Highlight">
        <HighlightSection />
      </Section>

      <Section title="Border">
        <select
          value={activeBorder(s)}
          onChange={(e) => s.set({ border: e.target.value as (typeof BORDERS)[number] })}
        >
          {BORDERS.map((b) => (
            <option key={b} value={b}>
              {BORDER_LABELS[b]}
            </option>
          ))}
        </select>
        <label className="range">
          Width
          <input
            type="range"
            min={0}
            max={3}
            step={0.05}
            value={s.borderScale}
            style={fill(s.borderScale, 0, 3)}
            onChange={(e) => s.set({ borderScale: Number(e.target.value) })}
          />
          <span>{Math.round(s.borderScale * 100)}%</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={s.grid ?? !!s.spec.grid}
            onChange={(e) => s.set({ grid: e.target.checked })}
          />
          Grid
        </label>
        <label className="range">
          Grid size
          <input
            type="range"
            min={0.25}
            max={3}
            step={0.05}
            value={s.gridScale}
            disabled={!(s.grid ?? !!s.spec.grid)}
            style={fill(s.gridScale, 0.25, 3)}
            onChange={(e) => s.set({ gridScale: Number(e.target.value) })}
          />
          <span>{Math.round(s.gridScale * 100)}%</span>
        </label>
      </Section>

      <Section title="Colours">
        <div className="colors">
          {COLOR_LABELS.map(([key, label]) => (
            <label key={key}>
              <input
                type="color"
                value={s.spec.colors[key] as string}
                onChange={(e) => s.setColor(key, e.target.value)}
              />
              {label}
            </label>
          ))}
          {EXTRA_LABELS.map(([key, label]) => (
            <label key={key}>
              <input
                type="color"
                value={(s.spec.colors[key] as string) ?? derived[key as keyof typeof derived]}
                onChange={(e) => s.setColor(key, e.target.value)}
              />
              {label}
            </label>
          ))}
          {/* A glyph pattern is inked in its layer's colour, so it has no ink picker of its own. */}
          {Object.entries(s.spec.patterns ?? {}).filter(([, p]) => p.type !== "glyphs").map(([layer]) => (
            <label key={`p${layer}`}>
              <input
                type="color"
                value={s.spec.patterns![layer as "water"]!.color}
                onChange={(e) => s.setPatternColor(layer as "water", e.target.value)}
              />
              {PATTERN_LABELS[layer] ?? layer}
            </label>
          ))}
          {Object.entries(s.spec.roadColors ?? {}).map(([cls, col]) => (
            <label key={`r${cls}`}>
              <input type="color" value={col} onChange={(e) => s.setRoadColor(cls, e.target.value)} />
              {cls} roads
            </label>
          ))}
          {s.spec.colors.buildings.map((col, i) => (
            <label key={`b${i}`}>
              <input
                type="color"
                value={col}
                onChange={(e) => {
                  const next = [...s.spec.colors.buildings];
                  next[i] = e.target.value;
                  s.setColor("buildings", next);
                }}
              />
              Building {i + 1}
            </label>
          ))}
        </div>
      </Section>

      <section>
        <button
          className="surprise"
          onClick={() => {
            s.randomise();
            const next = usePoster.getState();
            telemetry.randomise(next.spec.id, next.title, next.drift?.percent ?? 0);
          }}
        >
          🎲 Surprise me
        </button>
        <div className="hint">Randomise style, city &amp; palette.</div>
      </section>

      <Section title="Location" open>
        <LocationSearch />
        <div className="hint">{formatCoords(s.view.center)} · z{s.view.zoom.toFixed(1)}</div>
      </Section>

      <Section title="Export" open>
        <select aria-label="Format" value={size.format} onChange={(e) => s.set({ sizeId: nearestIn(e.target.value, px.width) })}>
          {FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        <select aria-label="Resolution" value={s.sizeId} onChange={(e) => s.set({ sizeId: e.target.value })}>
          {SIZES.filter((z) => z.format === size.format).map((z) => (
            <option key={z.id} value={z.id}>
              {z.unit === "px" ? `${z.width} × ${z.height} · ${z.label}` : z.label}
            </option>
          ))}
        </select>
        {size.unit === "mm" && (
          <select value={s.dpi} onChange={(e) => s.set({ dpi: Number(e.target.value) })}>
            {[150, 200, 300].map((d) => (
              <option key={d} value={d}>
                {d} DPI
              </option>
            ))}
          </select>
        )}
        {size.unit === "mm" && (
          <div className="hint">
            {px.width} × {px.height} px
          </div>
        )}
        <button
          className="primary"
          onClick={doExport} disabled={status === "Rendering…"}>
          Download PNG
        </button>
        <div className="row">
          <button onClick={savePreset}>Save config</button>
          <button onClick={() => fileRef.current?.click()}>Load config</button>
        </div>
        <button className="add-gallery" onClick={() => s.setSubmitting(true)}>
          ✦ Add to Gallery
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={loadPreset} />
        {status && <div className="hint">{status}</div>}
      </Section>

      <p className="hint privacy">Cookies not tracked. Anonymous telemetry collected.</p>
    </aside>
  );
}
