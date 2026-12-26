# Architecture

LineFocus is a local-only single-page PWA organized around a single-source-of-truth layout engine in `src/layout/`.

## Module Boundaries

- **`src/layout/`**: Pure TypeScript geometry engine (zero DOM/React/PDF.js imports). Handles upright rotation normalization, baseline clustering, drop caps, superscripts, ligatures, faux-bold deduplication, and ratio-aware page reliability classification.
- **`src/features/worker/`**: Runs `detectPageLines()` in an ES Module Web Worker (`layout.worker.ts`) with a synchronous main-thread fallback if Workers are unavailable.
- **`src/features/session/sessionReducer.ts`**: Pure `useReducer` state machine for document lifecycle (`doc` + `loadingTask`), active page/line position, zoom, focus mode, manual ruler, and screen-reader announcements.
- **`src/pdf/`**: Lazily imports `pdfjs-dist` (`6.5.438`) on first PDF open, serves `standard_fonts` locally via Vite middleware/build copy, disables PDF scripting, and tears down previous documents via `loadingTask.destroy()`.
- **`src/reader/`**:
  - Mounts a sliding window of page containers (`activePage ± 4`) with top/bottom spacer divs and renders canvases for `activePage ± 2` (zeroing evicted canvas dimensions).
  - Renders a selectable, screen-reader-accessible text layer aligned to detected `VisualLine` boxes over the canvas.
  - Updates the dimming focus overlay via CSS geometry without redrawing the PDF canvas.
- **`src/storage/`**: Typed IndexedDB wrapper keyed by PDF fingerprint with an in-memory fallback when storage is unavailable.
