# PDF Compatibility Matrix

> **Honesty notice**: Automated verification currently covers synthetic reference PDFs (`fixtures/single-column-book.pdf` and `fixtures/edge-cases.pdf`). Real-world corpus testing across 20–30 public-domain books, arXiv papers, LaTeX theses, Google Docs exports, and scanned documents is scheduled in **Phase 1** (`scripts/corpus.mjs`). Until that corpus runs, do not treat synthetic fixture pass rates as real-world accuracy.

## Layout Support Status (v1)

| Layout Type | Status | Behavior | Notes |
| --- | --- | --- | --- |
| Single-column LTR prose (books, essays, Google Docs exports) | **Supported** | Automatic line focus | Handles drop caps, inline superscripts, headings, footnotes, headers/page numbers |
| Blank pages | **Supported** | Automatically skipped | Announces skipped page count to screen readers |
| Rotated (`90°` / `180°` / `270°`) & mixed page sizes | **Supported** | Upright normalization | Line indices stay zoom-invariant |
| Two-column academic papers (arXiv, IEEE, journals) | **Supported (Experimental)** | Vertical-banded left → right column focus | Handles mixed full-width titles/captions between two-column sections; corpus validation pending |
| Dense tables & financial schedules | **Fallback** | Detected -> Manual Ruler | Prevents horizontal jumping across table cells |
| Scanned / image-only PDFs | **Fallback** | Detected -> Manual Ruler | No OCR in v1 |
| Right-to-left (RTL) scripts | **Fallback** | Detected -> Manual Ruler | Planned for a future release |
| Password-protected / encrypted PDFs | **Unsupported** | Clear error message | Unlock locally before opening |

## Real-World Corpus Scoreboard (Phase 1 — Pending)

| Corpus Document | Source / License | Pages | Body Lines | Detected | Reliability Classification | Known Issues |
| --- | --- | --- | --- | --- | --- | --- |
| *Pending Phase 1 corpus run* | — | — | — | — | — | Run `scripts/corpus.mjs` once networked CI is live |

Found a real PDF where LineFocus misbehaves? Please file a **PDF Compatibility Report** using the GitHub issue template.
