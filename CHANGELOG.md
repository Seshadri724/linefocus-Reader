# Changelog

## [0.1.0] — Unreleased Alpha

Initial working prototype with:
- Local-only PDF loading via `pdfjs-dist` `6.5.438` (`loadingTask.destroy()` teardown, local `standard_fonts` serving, `enableScripting: false`).
- Pure-TypeScript single-column visual line detector (`src/layout/`) offloaded to a Web Worker, with ratio-aware reliability classification and Manual Ruler fallback.
- Focus overlay (`1` / `3` / `5` lines, `Shift`-to-reveal, click-to-jump), page jump, full-document text search, close document, selectable text layer, IndexedDB per-document persistence, and offline PWA manifest.
- Unit, property-invariant, and Playwright E2E tests (synthetic fixtures; real-world corpus testing pending).
