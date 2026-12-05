/**
 * Phones get the full-screen poster with a bottom sheet for the controls. A phone is
 * a touch screen whose shorter side is under 600 CSS px; using the shorter side keeps
 * a phone a phone in landscape, while tablets keep the side-panel layout.
 * `?phone=1` forces it for testing on a desktop browser.
 */
export const IS_PHONE =
  new URLSearchParams(location.search).get("phone") === "1" ||
  (matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600);

const landscape = matchMedia("(orientation: landscape)");

/** The size a phone defaults to: its own wallpaper upright, a 1080p widescreen on its side. */
export function phoneSizeId(): "phone" | "desktop-1080p" {
  return landscape.matches ? "desktop-1080p" : "phone";
}

/** Calls back with the new default size whenever the phone is turned. */
export function onPhoneTurn(cb: (sizeId: "phone" | "desktop-1080p") => void) {
  landscape.addEventListener("change", () => cb(phoneSizeId()));
}
