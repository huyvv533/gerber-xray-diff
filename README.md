# 🔬 gerber-xray-diff

[![CI & GitHub Pages](https://github.com/huyvv533/gerber-xray-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/huyvv533/gerber-xray-diff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0284c7.svg)](package.json)

**Zero-dependency RS-274X PCB Gerber parser (flashes, polygon pads, `G02`/`G03` circular arcs, `G36`/`G37` pours), micron-precision geometric diff engine, layer manufacturing metrics, and interactive X-Ray SVG overlay renderer (`v1.1.0`).**

👉 **Live Interactive PCB Gerber Diff Viewer:** [https://huyvv533.github.io/gerber-xray-diff/](https://huyvv533.github.io/gerber-xray-diff/)

---

## Why `gerber-xray-diff`?

Text-based `git diff` on PCB manufacturing artwork (`.gbr`, `.gtl`, `.gbl`, `.gts`) is unreadable—especially when an EDA export changes coordinate precision (`%FSLAX24Y24*%` vs `%FSLAX46Y46*%`), switches imperial/metric units (`%MOIN*%` vs `%MOMM*%`), or reorders aperture codes.

`gerber-xray-diff` parses RS-274X artwork into normalized millimeter geometry and performs **bipartite primitive matching** within configurable micron tolerances (`default: 5 µm`):

- **Unchanged Copper/Mask:** Ghosted in neutral slate so engineers keep board context.
- **Modified (`Δx`, `Δy`, `Δwidth` in µm):** Highlights shifted pads (e.g., `+80 µm` QFN pin nudge) or resized trace widths in Solar Amber.
- **Added Primitives:** Highlighted in Emerald (`#10b981`).
- **Removed Primitives:** Highlighted in Crimson (`#ef4444`).
- **Layer Polarity Aware:** Tracks `%LPD*%` dark copper and `%LPC*%` clear cutouts alongside `G36/G37` polygon copper pours.

---

## CLI Usage

```bash
# Render an X-Ray visual diff SVG and fail CI (exit 1) if copper geometry changed beyond 5 microns
node ./bin/gerber-xray-diff.mjs board-revA.gtl board-revB.gtl --out copper-diff.svg --tolerance 0.005

# Emit structured JSON manufacturing delta report & layer track/bbox stats
node ./bin/gerber-xray-diff.mjs board-revA.gtl board-revB.gtl --json
node ./bin/gerber-xray-diff.mjs stats board-revB.gtl --json
```

---

## TypeScript / ESM SDK

```ts
import {
  parseGerberRs274x,
  diffGerberLayers,
  renderGerberDiffSvg,
} from "gerber-xray-diff";

const revA = parseGerberRs274x(gerberTextA);
const revB = parseGerberRs274x(gerberTextB);
const diff = diffGerberLayers(revA, revB, 0.005); // 5-micron tolerance
const svg = renderGerberDiffSvg(diff, { mode: "xray" });
```

---

## License

Released under the [MIT License](LICENSE) by [Huy Vu (`@huyvv533`)](https://github.com/huyvv533).
