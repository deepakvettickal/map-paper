# Changelog

All notable changes to map-paper are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/): a new style or feature bumps the minor version, a fix bumps the
patch, and anything that breaks saved configs or `?style=` links bumps the major version.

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
