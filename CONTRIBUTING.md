# Contributing to `gerber-xray-diff`

Contributions for additional RS-274X / Gerber X2 constructs, aperture macros, and real-world EDA export fixtures (KiCad, Altium, EasyEDA, Allegro) are welcome!

1. Keep **runtime dependencies at `0`**.
2. Add deterministic unit tests in `tests/gerberDiff.test.ts`.
3. Run `npm test && npm run build` and ensure `0` TypeScript errors before opening a pull request.
