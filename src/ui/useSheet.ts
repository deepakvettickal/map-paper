import { useRef, useState } from "react";

// A drag shorter than this is a tap; a release past this flips the sheet.
const TAP_PX = 8;
const FLIP_PX = 40;

/**
 * Bottom-sheet behaviour for the phone layout: drag the header up to open, down to
 * close, or tap it to toggle. The sheet follows the finger while dragging, then CSS
 * transitions it to whichever state it was released towards.
 */
export function useSheet() {
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    // The theme button inside the header is a button, not a handle.
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sheetRef.current?.classList.add("dragging");
    setTouched(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const sheet = sheetRef.current;
    if (!d || !sheet) return;
    d.dy = e.clientY - d.y;
    sheet.style.transform = open
      ? `translateY(${Math.max(0, d.dy)}px)`
      : `translateY(calc(100% - var(--peek) + ${Math.min(0, d.dy)}px))`;
  };

  const onPointerUp = () => {
    const d = drag.current;
    const sheet = sheetRef.current;
    drag.current = null;
    if (!d || !sheet) return;
    sheet.classList.remove("dragging");
    sheet.style.transform = "";
    if (Math.abs(d.dy) < TAP_PX) setOpen((o) => !o);
    else if (d.dy < -FLIP_PX) setOpen(true);
    else if (d.dy > FLIP_PX) setOpen(false);
  };

  return {
    open,
    /** True once the visitor has found the sheet, which stops the bounce. */
    touched,
    sheetRef,
    handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}
