# LineFocus — Local-First PDF Reader with Line Focus

A calm, local-first desktop PDF reader built with **TypeScript (strict)**, **React 19**, **Vite 8**, **pdfjs-dist 6.5.438**, **IndexedDB**, **Vitest**, **Playwright**, and **vite-plugin-pwa**.

LineFocus keeps the active line sharp while gently dimming the surrounding page—preserving the original PDF rendering (no text reflow) so readers stay oriented across long single-column books without losing the ability to look back.

## Key Features (v1)

- **Local-first & Private**: Files never leave your device. Zero accounts, zero analytics, zero third-party network requests, and full offline PWA support.
- **Visual Line Detection (`src/layout/`)**:
  - Normalizes PDF.js text positions to upright, zoom-invariant page coordinates (handling `0°`, `90°`, `180°`, `270°` rotation and mixed page sizes).
  - Clusters text runs by baseline using font-size-relative tolerances (`±0.35 × fontSize`), ordered left-to-right.
  - Handles superscripts/subscripts, drop caps, headings, footnotes, running headers, and page numbers.
  - Automatically flags unreliable layouts (scanned/image-only pages, two-column pages, dense tables, and RTL text) and offers the **Manual Ruler**.
- **Focus Overlay & Calm Navigation**:
  - Dim-only scrim (no blur by default) with a crisp `1`, `3`, or `5`-line clear window centered on the active line.
  - Anchors the active line slightly above viewport center (`~42%` from top), transitions smoothly across pages, and skips blank pages.
  - Auto-hiding toolbar during keyboard reading; returns on pointer movement, keyboard focus, or `Esc`.
  - Respects `prefers-reduced-motion: reduce`.
- **Manual Ruler**: Adjustable height (`[` / `]` or drag handle), movable by mouse drag or `↑` / `↓` keys.
- **Per-Document Persistence**: Remembers page, line index, zoom, focus state, and ruler settings per PDF fingerprint in IndexedDB, with an in-memory fallback when storage is unavailable and a one-click **Clear data** button.
- **Debug View (`?debug=1` or Debug toggle)**: Draws every detected line bounding box, baseline, index, role, superscript/drop-cap marker, and page reliability classification.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `↓` or `Space` | Next line (or nudge Manual Ruler down) |
| `↑` | Previous line (or nudge Manual Ruler up) |
| `F` | Toggle line focus on / off |
| `1`, `3`, `5` | Set clear window to 1, 3, or 5 lines |
| Hold `Shift` | Temporarily reveal full page |
| Click any line | Jump focus directly to that line |
| `[` / `]` | Decrease / increase Manual Ruler height |
| `Esc` | Reveal toolbar controls |

Shortcuts automatically ignore text inputs, selects, focused buttons (`Space`), and standard browser modifier combinations (`Ctrl`/`Cmd`/`Alt`).

## Getting Started

Requires **Node.js >= 20.19.0** (for Vite 8 and `vite-plugin-pwa` 2.0) and Python 3 (optional, only if regenerating PDF test fixtures).

```bash
npm install
npm run dev
```

### Build & Test Commands

```bash
# Strict TypeScript check + production PWA build
npm run build

# Unit & line-detection accuracy tests (Vitest)
npm test

# Zero-dependency Node layout accuracy verification (runs offline)
npm run verify:layout

# Playwright E2E tests (Chromium & Firefox against production build)
npx playwright install
npm run test:e2e
```

## Verification & Accuracy Report

Executed offline on `Linux x86_64` (2 vCPU, 7.8 GiB RAM, Node `v18.20.4`) via `npm run verify:layout` against the redistributable fixtures in `fixtures/single-column-book.pdf` and `fixtures/edge-cases.pdf`:

- **Single-column line detection accuracy**: **31 / 31 lines (100.00%)** matched against `fixtures/ground-truth.json` (target: `>= 98%`) in **4.62 ms** total across 4 pages (including drop cap, inline superscripts, headings, footnotes, running headers, page numbers, and blank-page detection).
- **Unsupported layout classification**: **6 / 6 passed** (`multi-column`, `table`, `landscape`, `scanned`, `blank`, `rtl`).

> **Note on browser & build verification**: `npm install`, `tsc -b`, `vite build`, `vitest`, and `playwright test` require network access to install npm packages and Node `>= 20.19.0`. Run the commands above on a networked machine (or enable internet access in the workspace settings) to execute the full Vite build, Vitest suite, Playwright E2E suite, and the 300-page / 20 MB browser performance benchmark.

## Security & Deployment

Every PDF is treated as untrusted:
- `pdfjs-dist` is pinned to `6.5.438` (includes the fix for `CVE-2026-16633`).
- `isEvalSupported: false`, `enableScripting: false`, and `useSystemFonts: false` are enforced in `src/pdf/pdfLoader.ts`.
- PDF.js worker is bundled locally (zero CDN fetches).

Deploy the static `dist/` directory to any HTTPS static host (Cloudflare Pages, Netlify, GitHub Pages, Nginx, Caddy) and configure these HTTP response headers:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none';
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

## Known Limitations (v1)

- **Single-column LTR focus**: Two-column layouts, dense tables, and right-to-left scripts are detected and routed to the Manual Ruler; automatic column segmentation and RTL line stepping are deferred to v2.
- **No OCR**: Scanned/image-only PDFs are detected and routed to the Manual Ruler.
- **Encrypted PDFs**: Password-protected PDFs display a clear message and must be unlocked locally before opening.
- **Large files**: A `150 MB` safety cap protects desktop browser memory.
