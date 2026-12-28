# Line Detection Algorithm

LineFocus detects visual lines directly from PDF.js `TextItem` geometry without reflowing the page.

## Pipeline

1. **Upright Normalization (`normalize.ts`)**:
   - Maps PDF bottom-left user-space coordinates (`transform: [a, b, c, d, tx, ty]`) into upright top-left page coordinates at scale `1.0`, accounting for `0°`, `90°`, `180°`, and `270°` page rotation.
   - Deduplicates faux-bold overlapping glyph stamps (identical text within `1.5 pt`).
2. **Body Font Estimation**:
   - Computes the character-weighted median font size to anchor all relative tolerances.
3. **Pre-Pass for Drop Caps & Superscripts (`lineDetector.ts`)**:
   - Oversized leading glyphs (`>= 1.8×` body size near the left margin with body text beside them) are held aside so they do not fuse lines 2–3 together.
   - Small short fragments (`<= 0.72×` body size, `<= 6` chars) vertically overlapping a neighbor are held aside as superscript/subscript candidates.
4. **Baseline Clustering**:
   - Primary fragments are sorted top-to-bottom by baseline, then left-to-right, and clustered using a font-size-relative tolerance of `max(2.5 pt, 0.35 × min(fontSizeA, fontSizeB))`.
   - Superscripts are absorbed into their closest vertically overlapping line; drop caps are attached to the first aligned body line, expanding its vertical cutout without merging subsequent lines.
   - Common PDF ligatures (`ﬁ`, `ﬂ`, `ﬀ`, `ﬃ`, `ﬄ`) are normalized during text joining.
   - Final bounding boxes are strictly clamped inside `[0, uprightWidth] × [0, uprightHeight]`.
5. **Role & Reliability Classification (`reliability.ts`)**:
   - Classifies `header`, `heading`, `body`, `footnote`, and `footer` (page numbers).
   - Segments symmetric two-column prose into vertical bands around full-width barriers (left → right reading order), and flags `blank`, `scanned`, dense `table` (`>= 4` multi-cell rows covering `>= 45%` of body lines), and `rtl` pages for the **Manual Ruler**.
