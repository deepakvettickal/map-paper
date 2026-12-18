# Changelog

All notable changes to map-paper are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/): a new style or feature bumps the minor version, a fix bumps the
patch, and anything that breaks saved configs or `?style=` links bumps the major version.

## [0.13.1] - 2026-12-18

### Fixed

- Pattern fills are drawn at the export's own resolution, so ASCII Art characters (and dots, stipple and
  hatching in other styles) stay sharp in 4K wallpapers and 300 DPI prints instead of being stretched from
  a 2× tile.

## [0.13.0] - 2026-12-18

### Added

- **Grid** checkbox and **Grid size** slider in the Border section: any style can show a grid over the map.
  Styles with their own grid (Blueprint, Circuit, Soviet Topo, Synthwave) start with it on.
- **Shoreline** style: sage land, stippled parks, dotted water, beige built-up areas and a pale survey grid.
- **ASCII Art** style: every fill is set in coloured monospace characters on black, like an image-to-ASCII
  converter. Buildings cycle through six colours.
- Styles can use a `glyphs` pattern, drawn as characters in the layer's own colour, and can now pattern the
  built-up (landuse) layer.
- Tests for the grid setting, saved-config round trips and every style file (`npm test`).
- `scripts/gallery.mjs` renders a style's README image from `docs/gallery/presets/<id>.json` when there is
  one, at the poster size it was saved from, and hides the map hint.

## [0.12.0] - 2026-12-10

### Changed

- The solid text panel inside the border is now a **Text panel inside border** checkbox in the Text section,
  off by default. The 22 styles that used to force it on (Nordic, Bauhaus, Watercolor and others) now open
  with the title over the map. Saved configs keep their panel setting; older ones open without it.

## [0.11.0] - 2026-12-08

### Changed

- The app opens on the Gallery tab. Links that name a style or place (`?style=`, `?lat=`/`?lng=`) still open
  in Build.

## [0.10.0] - 2026-12-05

### Added

- The GitHub link and the theme switcher sit in the top right of the Gallery tab too, as in Build.

## [0.9.0] - 2026-12-05

### Added

- Export is now a **format** (aspect ratio) and a **resolution**. New formats: Ultrawide 21:9 (including
  3440 × 1440 for 34" monitors), Super ultrawide 32:9, Laptop 16:10 and Laptop 3:2. Switching format keeps the
  closest resolution. Existing sizes keep their ids, so saved configs and `?size=` links open as before.
- Gallery posters show their aspect ratio next to the resolution.

## [0.8.3] - 2026-12-05

### Fixed

- Adding a poster with large highlights (a big park picked with Select Objects) to the gallery failed with "Bad
  request", because the config passed the 64 KB limit; downloading one also went uncounted. Both limits are now
  400 KB, and a config past that gets a clear message instead.

## [0.8.2] - 2026-12-05

### Fixed

- A highlight made of several selected objects, such as a park that spans map tiles, showed darker bands where
  the pieces overlapped and outlines along the seams. The pieces are now merged into one shape, filled once and
  outlined only around the outside. A **Merge borders** checkbox on the highlight card, on by default, turns
  this off.

## [0.8.1] - 2026-12-05

### Fixed

- On phones, the dark theme's gradient stopped above the bottom panel, leaving flat grey at the sides. It now
  fills the whole screen.

## [0.8.0] - 2026-12-05

### Changed

- The dark interface theme is lighter and sets the poster on a gradient of the current style's water and
  land colours, which fades to the new colours when you change style. Its poster shadow is much softer.
- Edit and Download on gallery posters use a matching pair of line icons.

## [0.7.0] - 2026-12-05

### Added

- **Edit** on every gallery poster opens its settings in Build, so you can change it or start your own from it.

### Changed

- New gallery posters are public straight away (`GALLERY_AUTO_APPROVE` in `wrangler.toml`). Hide one by setting
  its `approved` flag to false; turn the setting off to review posters before they appear.
- The stats call dice rolls "surprise me rolls".

### Fixed

- A poster added to the gallery from a phone came out slightly different from the preview, because the
  gallery redrew it on a laptop-sized frame. Saved configs now record the preview size, and the gallery
  redraws at exactly that size.
- Your own gallery posters disappeared on reload while waiting for approval. This browser now remembers
  them and shows them to you, faded and tagged "Awaiting approval", until they are approved.

## [0.6.0] - 2026-12-05

### Added

- **The Gallery.** A Gallery tab beside Build, showing posters people have shared, in rows that keep each
  poster's shape and fit wide and tall posters together. Each shows its style name, author, place, style,
  resolution and date, with an optional comment, and a Download button that rebuilds the full poster from
  its saved config.
- **✦ Add to Gallery** under Export: name your style (or roll for a suggestion), optionally add your name and
  a comment. Only a small thumbnail is stored, in Cloudflare R2. New posters appear for everyone once
  approved; the person who posted sees theirs straight away.
- Running totals under the gallery: posters downloaded, shared, dice rolls, visits, countries, and the most
  mapped city, which a monthly GitHub Action works out from where posters actually point.

### Changed

- The telemetry Firestore client is shared by the functions and the scripts, and can use a `gcloud` token.

## [0.5.0] - 2026-12-05

### Added

- A GitHub button next to the theme toggle, linking to the repo.
- Buy Me a Coffee: a Sponsor button on the GitHub repo and a badge in the README.

### Changed

- The colours behind Download PNG now drift slowly like a sea while you hover, as Surprise me does.
- The poster's shadow is stronger, in every interface theme.
- README: the TODOs section is gone, and the project layout and getting-started steps are up to date.

### Removed

- The keyboard click sounds on Download PNG and Surprise me.

## [0.4.0] - 2026-12-05

### Added

- Highlights, a new sidebar section for marking places on the poster.
  - **Select Objects:** click buildings, parks, water, roads or rivers. Every object clicked while the
    tool is on joins one highlight, and clicking an object again takes it out.
  - **Draw a shape:** click corners and double-click to close it.
  - Each highlight has its own colour, opacity, label, font and size, and is saved with the config.
  - Labels are Freeform or Callout, and can be dragged anywhere on the poster. A callout's leader line
    (straight, elbow or curve) follows the label.
  - Looks: plain text, filled badge, speech bubble, outlined text and text with a shadow.
- A thocky mechanical-keyboard click on Download PNG, and a double click on Surprise me. Both are synthesised
  in the browser, so there is no sound file to download.
- A README section on highlights, with a Hyde Park example.

### Changed

- Download PNG has a dark fill lit by violet and rose glows, after a Uiverse.io design by Javierrocadev.
- Only Style, Location and Export start expanded in the sidebar; the other sections start folded.
- Run it locally moved further down the README.

### Removed

- The old README hero image and the script that made it.

## [0.3.0] - 2026-12-05

### Added

- A phone layout. The poster fills the screen and the controls live in a bottom sheet: swipe the
  map-paper bar up to open it, swipe down or tap to close. The bar bounces twice after loading so it is
  easy to find. Tablets and desktops keep the side panel.
- On a phone, Export defaults to Phone wallpaper, and to Desktop 1080p when the phone is held sideways.
  Turning the phone switches between the two, but never overrides a size you picked yourself.
- `?phone=1` forces the phone layout, for checking it on a desktop browser.

### Changed

- The README now opens with a screenshot of the app.

### Fixed

- The app failed to start when opened over plain HTTP (for example a phone testing the dev server over
  Wi-Fi), because `crypto.randomUUID` only exists on secure pages. The live HTTPS site was not affected.

## [0.2.0] - 2026-12-05

### Added

- The app now opens on a hand-picked poster: Asakusa, Tokyo, in Ukiyo-e. Links that name a style or place
  still open what they ask for.
- Click any sidebar section title to fold it away. All sections start open.
- A one-off hint over the map shows how to drag and zoom. It comes back after 30 days, and says
  "pinch to zoom" on touch screens.
- A short privacy note at the bottom of the sidebar.

### Changed

- The light interface is now the default. A theme you picked before is still remembered.
- The sidebar sits on the right of the poster on wider screens.
- Location now sits between Surprise me and Export.
- Surprise me is frosted glass over a gradient taken from the current style's own colours, which drifts
  slowly on hover. Download PNG is frosted glass over the accent colour.
- Restyled sliders, with the track filled up to the handle.
- A deeper, layered shadow under the poster.
- The text under Surprise me now reads "Randomise style, city & palette."

### Privacy

- The anonymous telemetry session id is kept in memory instead of `sessionStorage`, so analytics writes
  nothing to your device. The site sets no cookies.

## [0.1.0]

- First release: 41 styles, the art renderer, borders, text, Surprise me, saved configs and PNG export up to
  8K and 300 DPI.

[0.3.0]: https://github.com/deepakvettickal/map-paper/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/deepakvettickal/map-paper/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/deepakvettickal/map-paper/releases/tag/v0.1.0
