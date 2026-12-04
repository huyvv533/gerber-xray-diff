# Changelog

## v1.1.0 (2026-12-04)

- **RS-274X Polygon Apertures & Circular Arcs:** Added `%ADD..P*` regular polygon aperture flashes (with vertex count and rotation) and `G02`/`G03` clockwise/counter-clockwise `I`/`J` circular arc interpolation with SVG `<path>`/`<circle>` rendering and micron arc diffing.
- **Layer Manufacturing Metrics (`computeLayerMetrics` & `stats` CLI):** Computes board bounding dimensions (`mm`), pad/trace/arc/region counts, clear-polarity counts, and exact total copper track length (`mm`).
- **TypeScript ESM Packaging & Governance:** Added explicit `"types"` export conditions in `package.json`, `--version` flag, `SECURITY.md`, and `CONTRIBUTING.md`.

## v1.0.0 (2026-11-28)

- Initial release with RS-274X metric/imperial parser, bipartite micron geometric diff engine, and Y-up X-Ray SVG renderer.
