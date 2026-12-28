# Changelog

## [0.1.0] — Alpha

- Local-only PDF loading via `pdfjs-dist` `6.5.438` (`loadingTask.destroy()` teardown, local `standard_fonts` serving, strict `connect-src 'self'` CSP, zero external requests — OCR removed so no CDN calls occur).
- Pure-TypeScript layout detector (`src/layout/`) offloaded to a Web Worker with recursive XY-Cut multi-column segmentation (including asymmetric sidebar + main columns), margin line-number filtering, block grouping (code/captions/equations), and Manual Ruler fallback pinned per page.
- Perceptual reading layer: asymmetric parafoveal look-ahead dimming, return-sweep left-edge pulse, spring-damped glide with smart rapid-step snap, cooling-ink fade trail, paragraph micro-detents, passive Drift Guard, structural Shift squint peek, active-recall next-line mask (`M`), directly grabbable focus window blinds, magnetic elastic wheel detents, optional Web Audio micro-ticks (default off), line-sweep read-along cursor, ambient 2px ETA edge ribbon with heat-ghosts, and finger-in-the-book return anchor (`Backspace` / `Alt+←`).
- Outline drawer, cross-line & hyphenated full-document search, bookmarks with Markdown export, Command Palette (`Ctrl+K`), WPM auto-pacer, local Web Speech read-along, IndexedDB persistence, OPFS recent books, and offline PWA manifest with `VITE_BASE_PATH` support for both root and subpath deploys.
- Fixed `TOGGLE_FOCUS` wiping pinned `manualRulerPages` on other pages, fixed `ensurePageLayout` stale closure / document-switch race, fixed synthetic 90° rotation test transform, and fixed asymmetric sidebar column threshold in `xyCut.ts`.
