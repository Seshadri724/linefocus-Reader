import type { NormalizedFragment, PageRotation, RawTextItem } from '../types/layout.ts';

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/;

type Matrix6 = readonly [number, number, number, number, number, number];

/**
 * Standard 2D affine matrix multiplication [a, b, c, d, e, f] (identical to
 * pdfjsLib.Util.transform) with zero external runtime dependency.
 */
function multiplyTransform(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/**
 * Builds the exact PDF.js upright viewport transform matrix (scale = 1.0,
 * origin top-left, y downward) for page rotations 0, 90, 180, and 270.
 */
function buildUprightViewportTransform(
  pageWidth: number,
  pageHeight: number,
  rotation: PageRotation,
): { transform: Matrix6; uprightWidth: number; uprightHeight: number } {
  switch (rotation) {
    case 90:
      return {
        transform: [0, 1, 1, 0, 0, 0],
        uprightWidth: pageHeight,
        uprightHeight: pageWidth,
      };
    case 180:
      return {
        transform: [-1, 0, 0, 1, pageWidth, 0],
        uprightWidth: pageWidth,
        uprightHeight: pageHeight,
      };
    case 270:
      return {
        transform: [0, -1, -1, 0, pageHeight, pageWidth],
        uprightWidth: pageHeight,
        uprightHeight: pageWidth,
      };
    case 0:
    default:
      return {
        transform: [1, 0, 0, -1, 0, pageHeight],
        uprightWidth: pageWidth,
        uprightHeight: pageHeight,
      };
  }
}

/**
 * Normalizes raw PDF.js TextItems into upright top-left page-space coordinates
 * at scale 1.0 by composing the upright viewport matrix with each item's
 * affine transform. Preserves real horizontal width/height on rotated pages,
 * filters vertical rotated chart/axis labels, and deduplicates faux-bold stamps.
 */
export function normalizeTextItems(
  items: readonly RawTextItem[],
  pageWidth: number,
  pageHeight: number,
  rotation: PageRotation,
): { fragments: NormalizedFragment[]; uprightWidth: number; uprightHeight: number } {
  const { transform: vpTransform, uprightWidth, uprightHeight } =
    buildUprightViewportTransform(pageWidth, pageHeight, rotation);

  const rawFragments: NormalizedFragment[] = [];

  for (const item of items) {
    const cleaned = item.str.replace(/\u0000/g, '');
    if (cleaned.trim().length === 0) {
      continue;
    }

    const composed = multiplyTransform(vpTransform, item.transform);
    const [a, b, c, d, tx, ty] = composed;

    // Filter vertically oriented labels (45°..135° in upright page space, such
    // as Y-axis labels on charts) so they never merge into horizontal prose.
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01) {
      const angleDeg = Math.abs((Math.atan2(b, a) * 180) / Math.PI);
      if (angleDeg >= 45 && angleDeg <= 135) {
        continue;
      }
    }

    const fontSize = Math.max(
      1,
      Math.hypot(a, b) || Math.hypot(c, d) || item.height || 10,
    );
    const width = Math.max(
      0.5,
      Math.abs(item.width) || cleaned.length * fontSize * 0.45,
    );
    const height = Math.max(fontSize, Math.abs(item.height) || fontSize * 1.15);

    // Handle 180-degree mirrored horizontal runs cleanly
    const x = a < 0 ? tx - width : tx;
    const baselineY = ty;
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
