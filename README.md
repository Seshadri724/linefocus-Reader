# LineFocus (`0.1.0`)

**A local-only, open-source line-focus reader for PDFs that preserves the original page layout, moves smoothly with your eyes, and falls back to a manual ruler when detection is unreliable.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Status: Early Alpha (`0.1.0`).** All PDF processing runs strictly in your browser with a strict `connect-src 'self'` CSP and zero external requests. See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for measured real-world corpus results and current layout limits.

## What It Does Today

- **Strictly local-only**: Files stay in your browser. Zero accounts, zero analytics, zero external font/CDN/API requests — enforced by CSP (`connect-src 'self'`) and verifiable in DevTools.
- **Original layout preserved**: Renders PDF pages to `<canvas>` with PDF.js's native selectable/screen-reader text layer — no destructive text reflow.
- **Perceptual line focus & Manual Ruler**:
  - `1` / `3` / `5`-line sharp window with **asymmetric parafoveal look-ahead**, **return-sweep left-edge pulse**, **cooling-ink fade trail**, **spring-damped glide** (instant snap when rapid stepping), and **paragraph breath-mark detents**.
  - **Passive Drift Guard** (subtle breathing cue when idle > 2.5× expected line dwell time), **ambient 2px "minutes left" edge ribbon** with clickable heat-ghosts for paused/re-read lines, and **directly grabbable window lips**.
  - **Finger-in-the-book return anchor** (`Backspace` / `Alt+←` snaps back after jumping to figures, search matches, outline items, or far clicks).
  - **Structural squint peek** (hold `Shift` to reveal the full page with subtle heading/paragraph/block markers).
  - **Active-recall study mode** (`M` softly masks the next line until you advance).
  - **Optional tactile micro-tick audio** (Web Audio synthesized, default off, zero assets) and **magnetic elastic wheel detents**.
  - **Manual Ruler fallback** (pinned per page) for scanned, dense-table, or RTL pages.
- **Navigation & study tools**: Document outline / bookmarks drawer, cross-line & hyphenated full-document text search, line bookmarks with Markdown export, command palette (`Ctrl+K`), WPM auto-pacer with line-sweep cursor, local Web Speech read-along, auto-crop margins, and blank-page skipping.
- **Local persistence & offline PWA**: Remembers reading position, pinned ruler pages, bookmarks, and preferences in IndexedDB (with in-memory fallback), optional OPFS "Continue reading" shelf, OS PDF file handler (`launchQueue`), and one-click **Options → Clear all local data**.

## Keyboard Controls

| Key | Action |
| --- | --- |
| `↓` or `Space` | Next line (or nudge Manual Ruler down) |
| `↑` | Previous line (or nudge Manual Ruler up) |
| `J` / `K` | Next / previous paragraph |
| `F` | Toggle line focus (restores focus on a pinned Manual Ruler page without clearing other pages' pins) |
| `R` | Pin / unpin Manual Ruler for the current page |
| `M` | Toggle active-recall next-line mask |
| `1`, `3`, `5` | Set clear window to 1, 3, or 5 lines |
| Hold `Shift` | Temporarily reveal full page with structural squint highlights |
| `Backspace` / `Alt+←` | Snap back to return anchor after a jump |
| `B` | Bookmark current line |
| `P` | Toggle WPM auto-pacer |
| `Ctrl+K` / `Cmd+K` | Open Command Palette |
| `+` / `-` / `0` | Zoom in / out / reset |
| Click any line | Jump focus directly to that line |
| Drag top/bottom window lip | Resize clear window (snaps to 1 / 3 / 5 lines) |
| `[` / `]` | Resize Manual Ruler height |
| `Esc` | Reveal toolbar controls / close drawer |

## Local Development

Requires **Node.js >= 20.19.0**.

```bash
npm install
npm run dev
```

```bash
npm run typecheck      # Strict TypeScript check
npm test               # Vitest unit & property tests
npm run verify:layout  # Zero-dep offline layout verification
npm run build          # Production PWA bundle (set VITE_BASE_PATH for subpath hosting)
npm run check:budget   # Check initial JS gzip size against 250 KB target
npm run test:e2e       # Playwright E2E (Chromium + Firefox)
npm run test:corpus    # Run real-world PDF corpus (requires network)
```

## Known Limitations (`0.1.0`)

- **No OCR in v1**: Image-only / scanned PDFs are detected and directed to the Manual Ruler (removing external-CDN OCR keeps the zero-network privacy promise intact).
- **Complex layout limits**: Single-column prose and most two-column, three-column, and asymmetric sidebar layouts are segmented automatically via recursive XY-Cut; dense tables and RTL scripts fall back to the Manual Ruler. Check [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for measured real-world results.
- **Tuned defaults still evolving**: Perceptual timing, cooling trail, and drift-guard thresholds honor `prefers-reduced-motion` and are toggled under **Options**.

## Not Planned

Accounts, cloud sync, telemetry, external CDN assets, AI summarization/chat, or anything that makes an outbound network request.

## License

[MIT](LICENSE)
