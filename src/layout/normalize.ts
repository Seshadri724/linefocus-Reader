import type { NormalizedFragment, PageRotation, RawTextItem } from '../types/layout.ts';

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/;

/**
 * Normalizes raw PDF.js TextItems (bottom-left PDF user-space coordinates)
 * into upright top-left page-space coordinates at scale 1.0, accounting for
 * page rotation (0, 90, 180, 270) and deduplicating faux-bold glyph stamps.
 */
export function normalizeTextItems(
  items: readonly RawTextItem[],
  pageWidth: number,
  pageHeight: number,
  rotation: PageRotation,
): { fragments: NormalizedFragment[]; uprightWidth: number; uprightHeight: number } {
  const uprightWidth = rotation === 90 || rotation === 270 ? pageHeight : pageWidth;
  const uprightHeight = rotation === 90 || rotation === 270 ? pageWidth : pageHeight;

  const rawFragments: NormalizedFragment[] = [];

  for (const item of items) {
    const cleaned = item.str.replace(/\u0000/g, '');
    if (cleaned.trim().length === 0) {
      continue;
    }

    const [a, b, c, d, tx, ty] = item.transform;
    const fontSize = Math.max(
      1,
      Math.hypot(a, b) || Math.hypot(c, d) || item.height || 10,
    );
    const fragWidth = Math.max(0.5, Math.abs(item.width) || cleaned.length * fontSize * 0.45);
    const fragHeight = Math.max(fontSize, Math.abs(item.height) || fontSize * 1.15);

    // Map PDF user-space (origin bottom-left, y upward) into upright top-left space
    let x: number;
    let baselineY: number;
    let width = fragWidth;
    let height = fragHeight;

    switch (rotation) {
      case 90: {
        x = pageHeight - ty;
        baselineY = tx;
        width = fragHeight;
        height = fragWidth;
        break;
      }
      case 180: {
        x = pageWidth - tx - fragWidth;
        baselineY = ty;
        break;
      }
      case 270: {
        x = ty;
        baselineY = pageWidth - tx;
        width = fragHeight;
        height = fragWidth;
        break;
      }
      case 0:
      default: {
        x = tx;
        baselineY = pageHeight - ty;
        break;
      }
    }

    const ascent = height * 0.82;
    const y = Math.max(0, baselineY - ascent);
    const dir: 'ltr' | 'rtl' =
      item.dir === 'rtl' || RTL_CHAR_RE.test(cleaned) ? 'rtl' : 'ltr';

    rawFragments.push({
      text: cleaned,
      x,
      y,
      width,
      height,
      baselineY,
      fontSize,
      fontName: item.fontName ?? '',
      dir,
    });
  }

  // Deduplicate faux-bold overlapping duplicate stamps (same text within 1.5pt)
  const deduped: NormalizedFragment[] = [];
  for (const frag of rawFragments) {
    const isDuplicate = deduped.some(
      (existing) =>
        existing.text === frag.text &&
        Math.abs(existing.x - frag.x) <= 1.5 &&
        Math.abs(existing.baselineY - frag.baselineY) <= 1.5 &&
        Math.abs(existing.fontSize - frag.fontSize) <= 0.5,
    );
    if (!isDuplicate) {
      deduped.push(frag);
    }
  }

  return { fragments: deduped, uprightWidth, uprightHeight };
}

/**
 * Computes the character-weighted median font size on a page to anchor
 * relative tolerances (baseline clustering, superscripts, drop caps, headings).
 */
export function estimateBodyFontSize(fragments: readonly NormalizedFragment[]): number {
  if (fragments.length === 0) return 12;

  const weighted: Array<{ size: number; weight: number }> = fragments.map((f) => ({
    size: Math.round(f.fontSize * 2) / 2,
    weight: Math.max(1, f.text.trim().length),
  }));
  weighted.sort((a, b) => a.size - b.size);

  const totalWeight = weighted.reduce((acc, w) => acc + w.weight, 0);
  let cumulative = 0;
  for (const entry of weighted) {
    cumulative += entry.weight;
    if (cumulative >= totalWeight / 2) {
      return entry.size;
    }
  }
  return weighted[weighted.length - 1]?.size ?? 12;
}
