import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePoster } from "../store";
import { previewSize } from "../poster/Poster";
import { GitHubLink } from "../ui/GitHubLink";
import { ThemeButton } from "../ui/ThemeButton";
import { parsePreset, toPreset, type Preset } from "../config/preset";
import { fetchGallery, rememberMine, stillPending, submitToGallery, type GalleryItem } from "../services/gallery";
import { sessionId } from "../services/telemetry";
import { downloadBlob } from "../engine/exportPng";
import { STYLES } from "../styles";
import { DEFAULT_SIZE_ID, SIZES, formatOf, pixelSize } from "../config/sizes";
import type { Stats } from "../../functions/_lib/stats";
import { aspect, cachedThumbnail, galleryThumbnail, renderPreset, thumbnail } from "./render";
import { handle, styleName as suggestName } from "./names";

const GAP = 28;
/** How far ahead the layout may look for a poster that finishes a row neatly. */
const LOOKAHEAD = 8;

interface Slot {
  item: GalleryItem;
  w: number;
  h: number;
}

/**
 * Google Photos-style justified rows: every row fills the width and every poster keeps
 * its true shape. Rows are filled in order, but when the next poster would leave a row
 * too tall or squash it too short, a poster from a little further on that lands closer
 * to the target height takes its place. Mixed shapes then sit together, and no row is
 * left awkwardly tall or thin.
 */
function packRows(items: GalleryItem[], width: number, target: number): Slot[][] {
  const left = [...items];
  const rows: Slot[][] = [];
  while (left.length) {
    const row: GalleryItem[] = [];
    let sum = 0;
    const heightWith = (a: number) => (width - GAP * row.length) / (sum + a);
    for (;;) {
      if (!left.length) break;
      const window = left.slice(0, LOOKAHEAD);
      const hs = window.map((it) => heightWith(aspect(it.preset)));
      // Can any of the next few close the row near the target height?
      const closers = hs.map((h, i) => [h, i] as const).filter(([h]) => h <= target * 1.15);
      if (closers.length) {
        const [, i] = closers.reduce((best, c) => (Math.abs(c[0] - target) < Math.abs(best[0] - target) ? c : best));
        const [it] = left.splice(i, 1);
        row.push(it);
        sum += aspect(it.preset);
        break;
      }
      // Not yet: the row needs more width, so take the next poster in order.
      const it = left.shift()!;
      row.push(it);
      sum += aspect(it.preset);
    }
    // The last row keeps the target height rather than stretching a lone poster huge.
    const h = Math.min((width - GAP * (row.length - 1)) / sum, left.length ? Infinity : target);
    rows.push(row.map((item) => ({ item, w: aspect(item.preset) * h, h })));
  }
  return rows;
}

/** The PNG Download makes, e.g. "21:9 · 3440 × 1440 px", so its shape and size are no surprise. */
function resolution(p: Preset) {
  const size = SIZES.find((z) => z.id === p.output?.sizeId) ?? SIZES.find((z) => z.id === DEFAULT_SIZE_ID)!;
  const { width, height } = pixelSize(size, p.output?.dpi ?? 300);
  return `${formatOf(size).ratio} · ${width} × ${height} px`;
}

function baseStyleName(p: Preset) {
  return STYLES.find((s) => s.id === p.spec.id)?.name ?? p.spec.name;
}

/** Narrower than this, a tile's caption folds Download into an icon. */
const COMPACT_TILE = 240;

function Tile({ item, w, h }: Slot) {
  const [src, setSrc] = useState<string | null>(item.thumbUrl ?? null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Stored entries show their saved image. Older ones without one are rendered here,
    // once per page load, at the tile's on-screen size times the screen density.
    if (item.thumbUrl) return;
    let live = true;
    const px = Math.min(1400, Math.round(w * Math.min(2, window.devicePixelRatio || 1)));
    cachedThumbnail(item.id, item.preset, px).then(
      (url) => live && setSrc(url),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // Render once per item; resizing only rescales the image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  const [problem, setProblem] = useState<string | null>(null);
  const download = async () => {
    setBusy(true);
    setProblem(null);
    try {
      // Built from the saved config, the same way Download PNG makes it.
      const blob = await renderPreset(item.preset);
      const slug = item.styleName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      downloadBlob(blob, `${slug}-${item.preset.spec.id}.png`);
    } catch (e) {
      console.error("gallery download failed", e);
      setProblem("Could not render this poster. Try again, or on a computer.");
    } finally {
      setBusy(false);
    }
  };

  // Opens this poster's settings in Build, to change or download from there. The config
  // comes from the server, so it goes through the same checks as Load config.
  const edit = () => {
    const s = usePoster.getState();
    try {
      s.applyPreset(parsePreset(JSON.stringify(item.preset)));
      s.setAppView("build");
    } catch {
      setProblem("This poster's settings could not be opened.");
    }
  };

  const compact = w < COMPACT_TILE;
  const date = new Date(item.createdAt);
  return (
    <figure className={`tile${compact ? " compact" : ""}`} style={{ width: w }}>
      <div className="tile-img" style={{ height: h }}>
        {src ? (
          <img src={src} alt={`${item.styleName}: ${item.preset.text.title}`} loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <div className={failed ? "tile-failed" : "tile-loading"}>{failed ? "Could not render" : ""}</div>
        )}
      </div>
      <figcaption>
        <div className="tile-title">
          <strong title={item.styleName}>{item.styleName}</strong>
          {item.pending && (
            <span className="tile-pending" title="Only you can see this until it is approved">
              Awaiting approval
            </span>
          )}
          <button
            type="button"
            className="tile-dl"
            onClick={edit}
            title="Open in Build to change it"
            aria-label="Open this poster in Build to change it"
          >
            <TileIcon d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4" />
            {!compact && "Edit"}
          </button>
          <button
            type="button"
            className="tile-dl"
            onClick={download}
            disabled={busy}
            title="Download this poster as a PNG"
            aria-label="Download this poster as a PNG"
          >
            <TileIcon d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
            {compact ? (busy ? "…" : null) : busy ? "Rendering…" : "Download"}
          </button>
        </div>
        <div className="tile-meta">
          {item.author ? `by ${item.author} · ` : ""}
          {item.preset.text.title || "Untitled place"} · {baseStyleName(item.preset)} · {resolution(item.preset)}
          {Number.isNaN(date.getTime()) ? "" : ` · ${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}
        </div>
        {item.comment && <p className="tile-comment">{item.comment}</p>}
        {problem && <p className="hint error">{problem}</p>}
      </figcaption>
    </figure>
  );
}

function SubmitForm({ onDone }: { onDone: (item: GalleryItem) => void }) {
  const close = () => usePoster.getState().setSubmitting(false);
  const preset = useMemo(() => toPreset(usePoster.getState(), previewSize), []);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  // Shown as placeholders, and used as-is if the fields are left blank.
  const suggestion = useMemo(() => ({ name: suggestName(), author: handle() }), []);

  useEffect(() => {
    let live = true;
    thumbnail(preset, 520).then((u) => live && setPreview(u), () => undefined);
    return () => {
      live = false;
    };
  }, [preset]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending("Rendering your poster…");
    setError(null);
    try {
      // The gallery stores the thumbnail, so it is made once, here.
      const thumb = await galleryThumbnail(preset);
      setSending("Adding…");
      const item = await submitToGallery(
        { styleName: name.trim() || suggestion.name, author: author.trim() || suggestion.author, comment: comment.trim(), preset },
        thumb,
        sessionId(),
      );
      onDone(item);
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(null);
    }
  };

  const ratio = aspect(preset);
  return (
    <form className="submit-card" onSubmit={submit}>
      <div className="submit-preview" style={{ aspectRatio: String(ratio), width: ratio >= 1 ? 340 : 180 }}>
        {preview ? <img src={preview} alt="Your poster" /> : <div className="tile-loading" />}
      </div>
      <div className="submit-fields">
        <h2>Add your poster to the gallery</h2>
        <label className="field">
          Style name
          <div className="with-button">
            <input value={name} maxLength={60} placeholder={suggestion.name} onChange={(e) => setName(e.target.value)} />
            <button type="button" title="Suggest a name" onClick={() => setName(suggestName())}>
              🎲
            </button>
          </div>
        </label>
        <label className="field">
          <span>
          Your name <span className="optional">optional</span>
        </span>
          <input value={author} maxLength={40} placeholder={suggestion.author} onChange={(e) => setAuthor(e.target.value)} />
        </label>
        <label className="field">
          <span>
            Comment <span className="optional">optional</span>
          </span>
          <textarea
            value={comment}
            maxLength={280}
            rows={3}
            placeholder="What makes this place special to you?"
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        {error && <div className="hint error">{error}</div>}
        <div className="row">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!!sending}>
            {sending ?? "Add to Gallery"}
          </button>
        </div>
        <div className="hint">
          Once approved, anyone visiting map-paper can see and download it. You will see it straight away.
        </div>
      </div>
    </form>
  );
}

export function Gallery() {
  const submitting = usePoster((s) => s.submitting);
  const [items, setItems] = useState<GalleryItem[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchGallery(ctrl.signal).then(
      // Your own posters awaiting approval go first; only you see them.
      (approved) => setItems([...stillPending(approved).map((i) => ({ ...i, pending: true })), ...approved]),
      (e) => e.name !== "AbortError" && setError(String(e.message ?? e)),
    );
    // The totals are a nicety: if they fail, the footer just stays away.
    fetch("/api/stats", { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Stats | null>) : null))
      .then(setStats, () => undefined);
    return () => ctrl.abort();
  }, []);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const target = width < 600 ? 220 : 300;
  const rows = useMemo(() => (items && width ? packRows(items, width, target) : []), [items, width, target]);

  return (
    <main className="gallery">
      {submitting && (
        <SubmitForm
          onDone={(item) => {
            if (item.pending) rememberMine(item);
            setItems((xs) => [item, ...(xs ?? [])]);
          }}
        />
      )}
      <div className="brand-actions gallery-actions">
        <GitHubLink />
        <ThemeButton />
      </div>
      <header className="gallery-head">
        <p className="hint">Posters made and shared.</p>
      </header>
      <div ref={listRef} className="gallery-rows">
        {error && <div className="hint error">{error}</div>}
        {!items && !error && <div className="hint">Loading the gallery…</div>}
        {items && !items.length && <div className="hint">Nothing here yet. Be the first to add a poster.</div>}
        {rows.map((row, i) => (
          <div key={i} className="gallery-row" style={{ gap: GAP }}>
            {row.map(({ item, w, h }) => (
              <Tile key={item.id} item={item} w={w} h={h} />
            ))}
          </div>
        ))}
      </div>
      {items && stats && <StatsFooter stats={stats} />}
    </main>
  );
}


/** A colophon under the gallery, like the back page of a printed atlas: hand-lettered figures. */
function StatsFooter({ stats }: { stats: Stats }) {
  const n = (v: number) => v.toLocaleString();
  const figures: [string | null, string][] = [
    [stats.exports ? n(stats.exports) : null, stats.exports === 1 ? "poster downloaded" : "posters downloaded"],
    // A zero reads as an empty site rather than a fact worth stating.
    [stats.shared ? n(stats.shared) : null, "shared here"],
    [stats.rolls ? n(stats.rolls) : null, stats.rolls === 1 ? "surprise me roll" : "surprise me rolls"],
    [stats.visits ? n(stats.visits) : null, "visits"],
    [stats.countries ? n(stats.countries) : null, "countries"],
    [stats.city?.name ?? null, "most mapped city"],
  ];
  return (
    <footer className="gallery-stats">
      <div className="gallery-stats-rule" aria-hidden="true" />
      <p className="gallery-stats-kicker">So far</p>
      <dl>
        {figures
          .filter(([v]) => v)
          .map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </footer>
  );
}

/** Edit and Download share one line icon style, so the pair reads as a set. */
function TileIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
