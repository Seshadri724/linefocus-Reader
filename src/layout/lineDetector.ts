import type {
  BoundingBox,
  LineRole,
  NormalizedFragment,
  PageGeometryInput,
  PageLayout,
  VisualLine,
} from '../types/layout.ts';
import { estimateBodyFontSize, normalizeTextItems } from './normalize.ts';
import { assessPageReliability } from './reliability.ts';

interface MutableCluster {
  fragments: NormalizedFragment[];
  baselineY: number;
  fontSize: number;
  hasSuperscript: boolean;
  hasDropCap: boolean;
  dropCapFragment: NormalizedFragment | null;
}

const PAGE_NUMBER_RE = /^[-–—]?\s*(\d{1,5}|[ivxlcdm]{1,7})\s*[-–—]?$/i;

function computeBox(
  fragments: readonly NormalizedFragment[],
  dropCap: NormalizedFragment | null,
): BoundingBox {
  const all = dropCap ? [...fragments, dropCap] : fragments;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const f of all) {
    minX = Math.min(minX, f.x);
    minY = Math.min(minY, f.y);
    maxX = Math.max(maxX, f.x + f.width);
    maxY = Math.max(maxY, f.y + f.height);
  }

  return {
    x: round2(minX),
    y: round2(minY),
    width: round2(Math.max(1, maxX - minX)),
    height: round2(Math.max(1, maxY - minY)),
  };
}

function joinLineText(
  fragments: readonly NormalizedFragment[],
  dropCap: NormalizedFragment | null,
): string {
  const sorted = [...fragments].sort((a, b) => a.x - b.x);
  let out = dropCap ? dropCap.text.trim() : '';

  for (let i = 0; i < sorted.length; i++) {
    const frag = sorted[i]!;
    const prev = i > 0 ? sorted[i - 1]! : null;

    if (!prev) {
      if (dropCap) {
        // Attach drop cap directly when continuing a word (e.g. "T" + "he")
        const gapFromDrop = frag.x - (dropCap.x + dropCap.width);
        const needsSpace = gapFromDrop > frag.fontSize * 0.9;
        out += needsSpace ? ` ${frag.text.trimStart()}` : frag.text.trimStart();
      } else {
        out += frag.text;
      }
      continue;
    }

    const gap = frag.x - (prev.x + prev.width);
    const isSmallSuper = frag.fontSize < prev.fontSize * 0.78;
    const prevEndsSpace = /\s$/.test(out);
    const currStartsSpace = /^\s/.test(frag.text);

    if (isSmallSuper) {
      out = out.trimEnd() + frag.text.trimStart();
      continue;
    }
    if (
      !prevEndsSpace &&
      !currStartsSpace &&
      gap > Math.max(1.5, Math.min(prev.fontSize, frag.fontSize) * 0.18)
    ) {
      out += ' ';
    }
    out += frag.text;
  }

  return out.replace(/\s+/g, ' ').trim();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure-TypeScript visual line detector for single-column PDFs.
 * Handles zoom-invariant upright normalization, baseline clustering with
 * font-size-relative tolerance, superscripts/subscripts, drop caps, headings,
 * footnotes, running headers, and page numbers.
 */
export function detectPageLines(input: PageGeometryInput): PageLayout {
  const { fragments, uprightWidth, uprightHeight } = normalizeTextItems(
    input.items,
    input.width,
    input.height,
    input.rotation,
  );

  if (fragments.length === 0) {
    const reliability = assessPageReliability(
      fragments,
      [],
      uprightWidth,
      12,
      input.hasVisualContent ?? false,
    );
    return {
      pageNumber: input.pageNumber,
      width: uprightWidth,
      height: uprightHeight,
      rotation: input.rotation,
      bodyFontSize: 12,
      lines: [],
      navigableLineIndices: [],
      reliability,
    };
  }

  const bodyFontSize = estimateBodyFontSize(fragments);

  // 1. Identify drop-cap candidates (oversized 1-2 char glyph near left margin
  //    that has body text immediately to its right)
  const dropCaps: NormalizedFragment[] = [];
  const superscripts: NormalizedFragment[] = [];
  const primaryFragments: NormalizedFragment[] = [];

  for (const frag of fragments) {
    const trimmed = frag.text.trim();
    const isPotentialDropCap =
      trimmed.length <= 2 &&
      frag.fontSize >= bodyFontSize * 1.8 &&
      frag.x <= uprightWidth * 0.28 &&
      fragments.some(
        (other) =>
          other !== frag &&
          other.fontSize <= bodyFontSize * 1.25 &&
          other.x > frag.x + frag.width * 0.5 &&
          other.x < frag.x + frag.width + bodyFontSize * 2.5 &&
          other.y >= frag.y - bodyFontSize * 0.5 &&
          other.y <= frag.y + frag.height,
      );

    if (isPotentialDropCap) {
      dropCaps.push(frag);
      continue;
    }

    const isPotentialSuperscript =
      trimmed.length <= 6 &&
      frag.fontSize <= bodyFontSize * 0.72 &&
      fragments.some(
        (other) =>
          other !== frag &&
          other.fontSize >= bodyFontSize * 0.85 &&
          Math.abs(other.baselineY - frag.baselineY) <= other.fontSize * 0.95 &&
          frag.x >= other.x - other.fontSize &&
          frag.x <= other.x + other.width + other.fontSize * 1.8,
      );

    if (isPotentialSuperscript) {
      superscripts.push(frag);
      continue;
    }

    primaryFragments.push(frag);
  }

  // 2. Sort primary fragments top-to-bottom by baseline, then left-to-right
  primaryFragments.sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);

  // 3. Baseline clustering with font-size-relative tolerance
  const clusters: MutableCluster[] = [];
  for (const frag of primaryFragments) {
    let bestCluster: MutableCluster | null = null;
    let bestDist = Infinity;

    for (const cluster of clusters) {
      const refSize = Math.min(cluster.fontSize, frag.fontSize);
      const tolerance = Math.max(2.5, refSize * 0.35);
      const dist = Math.abs(cluster.baselineY - frag.baselineY);
      if (dist <= tolerance && dist < bestDist) {
        bestDist = dist;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.fragments.push(frag);
      // Update weighted average baseline
      const n = bestCluster.fragments.length;
      bestCluster.baselineY =
        (bestCluster.baselineY * (n - 1) + frag.baselineY) / n;
      bestCluster.fontSize = Math.max(bestCluster.fontSize, frag.fontSize);
    } else {
      clusters.push({
        fragments: [frag],
        baselineY: frag.baselineY,
        fontSize: frag.fontSize,
        hasSuperscript: false,
        hasDropCap: false,
        dropCapFragment: null,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);

  // 4. Absorb superscripts/subscripts into their parent line
  for (const sup of superscripts) {
    let target: MutableCluster | null = null;
    let bestScore = Infinity;

    for (const cluster of clusters) {
      const dy = Math.abs(cluster.baselineY - sup.baselineY);
      if (dy <= cluster.fontSize * 1.05 && dy < bestScore) {
        bestScore = dy;
        target = cluster;
      }
    }

    if (target) {
      target.fragments.push(sup);
      target.hasSuperscript = true;
    } else {
      // Fallback: standalone line if no parent exists
      clusters.push({
        fragments: [sup],
        baselineY: sup.baselineY,
        fontSize: sup.fontSize,
        hasSuperscript: false,
        hasDropCap: false,
        dropCapFragment: null,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);

  // 5. Attach drop caps to the first body line aligned with the drop cap's top
  for (const dc of dropCaps) {
    const target = clusters.find((cluster) => {
      const firstFrag = cluster.fragments[0];
      if (!firstFrag) return false;
      const clusterTop = Math.min(...cluster.fragments.map((f) => f.y));
      const clusterLeft = Math.min(...cluster.fragments.map((f) => f.x));
      return (
        clusterLeft > dc.x &&
        clusterTop >= dc.y - bodyFontSize * 0.6 &&
        clusterTop <= dc.y + dc.height * 0.65
      );
    });

    if (target) {
      target.hasDropCap = true;
      target.dropCapFragment = dc;
    } else {
      clusters.push({
        fragments: [dc],
        baselineY: dc.baselineY,
        fontSize: dc.fontSize,
        hasSuperscript: false,
        hasDropCap: true,
        dropCapFragment: null,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);

  // 6. Build VisualLines and classify roles (header, heading, body, footnote, footer)
  const rawLines = clusters.map((cluster, idx) => {
    const box = computeBox(cluster.fragments, cluster.dropCapFragment);
    const text = joinLineText(cluster.fragments, cluster.dropCapFragment);
    return {
      idx,
      box,
      text,
      baselineY: round2(cluster.baselineY),
      fontSize: round2(cluster.fontSize),
      hasSuperscript: cluster.hasSuperscript,
      hasDropCap: cluster.hasDropCap,
      fragmentCount:
        cluster.fragments.length + (cluster.dropCapFragment ? 1 : 0),
    };
  });

  const lines: VisualLine[] = [];
  const navigableLineIndices: number[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i]!;
    const topRatio = cur.box.y / uprightHeight;
    const bottomRatio = (cur.box.y + cur.box.height) / uprightHeight;

    let role: LineRole = 'body';

    if (
      i === 0 &&
      topRatio <= 0.08 &&
      cur.fontSize <= bodyFontSize * 0.95 &&
      cur.text.length <= 80
    ) {
      role = 'header';
    } else if (
      i === rawLines.length - 1 &&
      bottomRatio >= 0.91 &&
      (PAGE_NUMBER_RE.test(cur.text) ||
        (cur.fontSize <= bodyFontSize * 0.92 && cur.text.length <= 60))
    ) {
      role = 'footer';
    } else if (cur.fontSize >= bodyFontSize * 1.18) {
      role = 'heading';
    } else if (
      bottomRatio >= 0.72 &&
      cur.fontSize <= bodyFontSize * 0.88 &&
      !PAGE_NUMBER_RE.test(cur.text)
    ) {
      role = 'footnote';
    }

    const navigable = role !== 'header' && role !== 'footer';
    const navigableIndex = navigable ? navigableLineIndices.length : -1;
    if (navigable) {
      navigableLineIndices.push(i);
    }

    lines.push({
      index: i,
      navigableIndex,
      pageNumber: input.pageNumber,
      text: cur.text,
      box: cur.box,
      baselineY: cur.baselineY,
      fontSize: cur.fontSize,
      role,
      navigable,
      hasSuperscript: cur.hasSuperscript,
      hasDropCap: cur.hasDropCap,
      fragmentCount: cur.fragmentCount,
    });
  }

  const reliability = assessPageReliability(
    fragments,
    lines,
    uprightWidth,
    bodyFontSize,
    input.hasVisualContent ?? false,
  );

  return {
    pageNumber: input.pageNumber,
    width: uprightWidth,
    height: uprightHeight,
    rotation: input.rotation,
    bodyFontSize,
    lines,
    navigableLineIndices,
    reliability,
  };
}
