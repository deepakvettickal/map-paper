import { usePoster } from "../store";
import { FONTS } from "../config/fonts";
import { fill } from "./range";
import {
  LABEL_PLACEMENTS,
  LABEL_STYLES,
  LEADER_LABELS,
  LEADER_STYLES,
  isCallout,
  CALLOUT_OFFSET,
  usesTextColor,
  type LeaderStyle,
  LABEL_STYLE_LABELS,
  MIN_POINTS,
  PLACEMENT_LABELS,
  type Highlight,
  type LabelPlacement,
  type LabelStyle,
} from "../config/highlight";


function HighlightEditor({ h, index }: { h: Highlight; index: number }) {
  const update = usePoster((s) => s.updateHighlight);
  const remove = usePoster((s) => s.removeHighlight);
  const set = (patch: Partial<Highlight>) => update(h.id, patch);

  return (
    <div className="hl-card">
      <div className="hl-head">
        <span className="hl-swatch" style={{ background: h.color }} />
        <strong>Highlight {index + 1}</strong>
        <button type="button" className="link" onClick={() => remove(h.id)}>
          Remove
        </button>
      </div>
      <input value={h.label} placeholder="Label, e.g. Rosie's Bakery" onChange={(e) => set({ label: e.target.value })} />
      <div className="colors">
        <label>
          <input type="color" value={h.color} onChange={(e) => set({ color: e.target.value })} />
          Fill
        </label>
        {usesTextColor(h.labelStyle) && (
          <label>
            <input type="color" value={h.textColor} onChange={(e) => set({ textColor: e.target.value })} />
            Label text
          </label>
        )}
      </div>
      <label className="range">
        Opacity
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={h.opacity}
          style={fill(h.opacity, 0, 1)}
          onChange={(e) => set({ opacity: Number(e.target.value) })}
        />
        <span>{Math.round(h.opacity * 100)}%</span>
      </label>
      {h.shapes.filter((sh) => sh.kind === "area").length > 1 && (
        <label className="check" title="Join the selected objects into one shape, with one outline around the outside">
          <input type="checkbox" checked={h.merge !== false} onChange={(e) => set({ merge: e.target.checked })} />
          Merge borders
        </label>
      )}
      <label className="field">
        Label font
        <select value={h.font} onChange={(e) => set({ font: e.target.value })}>
          {FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>
              {f}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label className="field">
          Placement
          <select value={h.placement} onChange={(e) => {
              const placement = e.target.value as LabelPlacement;
              // A callout sitting on its own shape would have no leader to see.
              const onShape = Math.hypot(h.offset[0], h.offset[1]) < 3;
              set(isCallout(placement) && onShape ? { placement, offset: CALLOUT_OFFSET } : { placement });
            }}>
            {LABEL_PLACEMENTS.map((p) => (
              <option key={p} value={p}>
                {PLACEMENT_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Look
          <select value={h.labelStyle} onChange={(e) => set({ labelStyle: e.target.value as LabelStyle })}>
            {LABEL_STYLES.map((st) => (
              <option key={st} value={st}>
                {LABEL_STYLE_LABELS[st]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {h.label.trim() && <div className="hint">Drag the label on the poster to move it.</div>}
      {isCallout(h.placement) && (
        <label className="field">
          Leader line
          <select value={h.leader} onChange={(e) => set({ leader: e.target.value as LeaderStyle })}>
            {LEADER_STYLES.map((st) => (
              <option key={st} value={st}>
                {LEADER_LABELS[st]}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="range">
        Size
        <input
          type="range"
          min={1}
          max={6}
          step={0.1}
          value={h.size}
          style={fill(h.size, 1, 6)}
          onChange={(e) => set({ size: Number(e.target.value) })}
        />
        <span>{Math.round((h.size / 2.4) * 100)}%</span>
      </label>
    </div>
  );
}

/** Mark a building or a hand-drawn area, then label it. */
export function HighlightSection() {
  const tool = usePoster((s) => s.highlightTool);
  const draft = usePoster((s) => s.draft);
  const highlights = usePoster((s) => s.highlights);
  const setTool = usePoster((s) => s.setHighlightTool);
  const undo = usePoster((s) => s.undoDraftPoint);
  const finish = usePoster((s) => s.finishDraft);

  return (
    <>
      <div className="row">
        <button type="button" className={tool === "pick" ? "active" : ""} onClick={() => setTool(tool === "pick" ? null : "pick")}>
          Select Objects
        </button>
        <button type="button" className={tool === "draw" ? "active" : ""} onClick={() => setTool(tool === "draw" ? null : "draw")}>
          Draw a shape
        </button>
      </div>
      {tool === "pick" && (
        <div className="hint tool-hint">
          Group multiple objects into one highlight: click buildings, parks, roads or water to add them, click again to
          remove, then press Select Objects again to finish.
        </div>
      )}
      {tool === "draw" && (
        <>
          <div className="hint tool-hint">
            Click the map to place corners ({draft.length} so far). Double-click or press Finish to close the shape.
          </div>
          <div className="row">
            <button type="button" onClick={undo} disabled={!draft.length}>
              Undo point
            </button>
            <button type="button" onClick={finish} disabled={draft.length < MIN_POINTS}>
              Finish
            </button>
          </div>
        </>
      )}
      {!tool && !highlights.length && (
        <div className="hint">Mark a shop, a home or a favourite park, and give it a label.</div>
      )}
      {highlights.map((h, i) => (
        <HighlightEditor key={h.id} h={h} index={i} />
      ))}
    </>
  );
}
