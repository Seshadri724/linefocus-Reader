# LineFocus (`0.1.0`)

**A local-only, open-source line-focus reader for single-column PDFs that preserves the original page layout and falls back to a manual ruler when detection is unreliable.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Status: Early Alpha (`0.1.0`).** Automated line-detection tests currently pass on synthetic reference fixtures, not a large real-world PDF corpus yet. Do not treat this as a finished 1.0 release. See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for current gaps.

## What It Does Today

- **Local-only**: Files stay in your browser. Zero accounts, zero analytics, zero external requests.
- **Original layout preserved**: Renders PDF pages to `<canvas>` with a selectable/screen-reader text layer aligned to detected lines—no text reflow.
- **Line focus & Manual Ruler**: Sharp `1` / `3` / `5`-line clear window, `Shift` to reveal the full page, click-to-jump, blank-page skipping, page jump, text search, close document, and a Manual Ruler fallback for scanned, dense-table, RTL, or complex multi-column pages.
- **Local persistence**: Remembers reading position and settings per PDF fingerprint in IndexedDB, with an in-memory fallback and a one-click **Clear data** button.

## Keyboard Controls

| Key | Action |
| --- | --- |
| `↓` or `Space` | Next line (or nudge Manual Ruler down) |
| `↑` | Previous line (or nudge Manual Ruler up) |
| `F` | Toggle line focus on / off |
| `1`, `3`, `5` | Set clear window to 1, 3, or 5 lines |
| Hold `Shift` | Temporarily reveal full page |
| Click any line | Jump focus directly to that line |
| `[` / `]` | Resize Manual Ruler height |
| `Esc` | Reveal toolbar controls |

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
npm run build          # Production PWA bundle
npm run check:budget   # Check initial JS gzip size against 250 KB target
npm run test:e2e       # Playwright E2E (Chromium + Firefox)
npm run test:corpus    # Run real-world PDF corpus (requires network)
```

## Known Limitations (`0.1.0`)

- **Real-world corpus pending**: Layout accuracy has only been measured automatically on synthetic fixtures (`fixtures/single-column-book.pdf` and `fixtures/edge-cases.pdf`). Real-world pass/fail numbers across 30–50 public PDFs are the primary next milestone.
- **No OCR / complex layout limits**: Symmetric two-column prose is segmented into left → right reading order (experimental; real-world corpus validation pending). Scanned pages, dense tables, RTL scripts, 3+ column layouts, and asymmetric sidebar pages should use the Manual Ruler.
- **No document outline / bookmarks yet**: Page jump and full-document text search are included; PDF outline navigation is planned.
- **No performance benchmarks published yet**: Bundle size, first-page render time, and line-step latency targets are defined in scripts/CI, not yet benchmarked across hardware.

## Not Planned

Accounts, cloud sync, telemetry, AI summarization/chat, or anything that makes an outbound network request.

## License

[MIT](LICENSE)
