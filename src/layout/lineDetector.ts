import type {
  BoundingBox,
  LineColumn,
  LineRole,
  NormalizedFragment,
  PageGeometryInput,
  PageLayout,
  VisualLine,
} from '../types/layout.ts';
import { estimateBodyFontSize, normalizeTextItems } from './normalize.ts';
import { assessPageReliability } from './reliability.ts';
import { segmentPageXYCut } from './xyCut.ts';

interface MutableCluster {
  fragments: NormalizedFragment[];
  baselineY: number;
  fontSize: number;
  hasSuperscript: boolean;
  hasDropCap: boolean;
  dropCapFragment: NormalizedFragment | null;
  column: LineColumn;
}

const PAGE_NUMBER_RE = /^[-–—]?\s*(\d{1,5}|[ivxlcdm]{1,7})\s*[-–—]?$/i;


const MARGIN_LINENO_RE = /^\d{1,4}$/;
const CAPTION_START_RE = /^(?:Figure|Fig\.|Table|Listing|Algorithm)\s+\d+/i;
const EQUATION_SYM_RE = /[=∑∫∏√±≤≥≠≈∞∂∇∈∀∃→←⇒⇔]|\(\d+(?:\.\d+)?\)$/;

/**
 * Strips narrow outer-margin sequential line-number columns (e.g. arXiv review
 * drafts or legal line numbers in the outer 8% left/right margin) so they do
 * not corrupt body line clustering or trap ArrowDown.
 */
function filterMarginLineNumbers(
  fragments: readonly NormalizedFragment[],
  pageWidth: number,
): NormalizedFragment[] {
  const leftMarginNums = fragments.filter(
    (f) =>
      MARGIN_LINENO_RE.test(f.text.trim()) &&
      f.x + f.width <= pageWidth * 0.085,
  );
  const rightMarginNums = fragments.filter(
    (f) =>
      MARGIN_LINENO_RE.test(f.text.trim()) &&
      f.x >= pageWidth * 0.915,
  );

  const toDrop = new Set<NormalizedFragment>();
  if (leftMarginNums.length >= 4) {
    for (const f of leftMarginNums) toDrop.add(f);
  }
  if (rightMarginNums.length >= 4) {
    for (const f of rightMarginNums) toDrop.add(f);
  }
  if (toDrop.size === 0) return [...fragments];
  return fragments.filter((f) => !toDrop.has(f));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeBox(
  fragments: readonly NormalizedFragment[],
  dropCap: NormalizedFragment | null,
  pageWidth: number,
  pageHeight: number,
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

  const clampedX = Math.max(0, Math.min(minX, Math.max(0, pageWidth - 1)));
  const clampedY = Math.max(0, Math.min(minY, Math.max(0, pageHeight - 1)));
  const clampedMaxX = Math.max(clampedX + 1, Math.min(maxX, pageWidth));
  const clampedMaxY = Math.max(clampedY + 1, Math.min(maxY, pageHeight));

  return {
    x: round2(clampedX),
    y: round2(clampedY),
    width: round2(Math.max(1, clampedMaxX - clampedX)),
    height: round2(Math.max(1, clampedMaxY - clampedY)),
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
        const gapFromDrop = frag.x - (dropCap.x + dropCap.width);
        const needsSpace = gapFromDrop > frag.fontSize * 0.9;
        out += needsSpace ? ` ${frag.text.trimStart()}` : frag.text.trimStart();
      } else {
        out += frag.text;
      }
      continue;
    }

    const gap = frag.x - (prev.x + prev.width);
    const isSmallSuper =
      frag.fontSize < prev.fontSize * 0.78 && frag.text.trim().length <= 6;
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

  return out
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/\s+/g, ' ')
    .trim();
}

function clusterZoneFragments(
  fragments: readonly NormalizedFragment[],
  zoneWidth: number,
  zoneLeftX: number,
  bodyFontSize: number,
  column: LineColumn,
): MutableCluster[] {
  if (fragments.length === 0) return [];

  const dropCaps: NormalizedFragment[] = [];
  const superscripts: NormalizedFragment[] = [];
  const primaryFragments: NormalizedFragment[] = [];

  for (const frag of fragments) {
    const trimmed = frag.text.trim();
    const isPotentialDropCap =
      trimmed.length <= 2 &&
      frag.fontSize >= bodyFontSize * 1.8 &&
      frag.x <= zoneLeftX + zoneWidth * 0.28 &&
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
      trimmed.length <= 5 &&
      frag.width <= bodyFontSize * 3.5 &&
      frag.fontSize <= bodyFontSize * 0.72 &&
      fragments.some(
        (other) =>
          other !== frag &&
          other.fontSize >= bodyFontSize * 0.85 &&
          Math.abs(other.baselineY - frag.baselineY) <= other.fontSize * 0.9 &&
          frag.x >= other.x - other.fontSize * 0.5 &&
          frag.x <= other.x + other.width + other.fontSize * 1.5,
      );

    if (isPotentialSuperscript) {
      superscripts.push(frag);
      continue;
    }

    primaryFragments.push(frag);
  }

  primaryFragments.sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);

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
      const n = bestCluster.fragments.length;
      bestCluster.baselineY = (bestCluster.baselineY * (n - 1) + frag.baselineY) / n;
      bestCluster.fontSize = Math.max(bestCluster.fontSize, frag.fontSize);
    } else {
      clusters.push({
        fragments: [frag],
        baselineY: frag.baselineY,
        fontSize: frag.fontSize,
        hasSuperscript: false,
        hasDropCap: false,
        dropCapFragment: null,
        column,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);

  for (const sup of superscripts) {
    let target: MutableCluster | null = null;
    let bestScore = Infinity;
    for (const cluster of clusters) {
      const dy = Math.abs(cluster.baselineY - sup.baselineY);
      if (dy <= cluster.fontSize * 1.0 && dy < bestScore) {
        bestScore = dy;
        target = cluster;
      }
    }
    if (target) {
      target.fragments.push(sup);
      target.hasSuperscript = true;
    } else {
      clusters.push({
        fragments: [sup],
        baselineY: sup.baselineY,
        fontSize: sup.fontSize,
        hasSuperscript: false,
        hasDropCap: false,
        dropCapFragment: null,
        column,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);

  for (const dc of dropCaps) {
    const target = clusters.find((cluster) => {
      if (cluster.fragments.length === 0) return false;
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
        column,
      });
    }
  }

  clusters.sort((a, b) => a.baselineY - b.baselineY);
  return clusters;
}

export function detectPageLines(input: PageGeometryInput): PageLayout {
  const { fragments: rawNormalized, uprightWidth, uprightHeight } = normalizeTextItems(
    input.items,
    input.width,
    input.height,
    input.rotation,
  );
  const fragments = filterMarginLineNumbers(rawNormalized, uprightWidth);

  if (fragments.length === 0) {
    const reliability = assessPageReliability(
      fragments,
      [],
      uprightWidth,
      12,
      input.hasVisualContent ?? false,
      1,
    );
    return {
      pageNumber: input.pageNumber,
      width: uprightWidth,
      height: uprightHeight,
      rotation: input.rotation,
      bodyFontSize: 12,
      columnCount: 1,
      contentBounds: null,
      lines: [],
      navigableLineIndices: [],
      reliability,
    };
  }

  const coreFragments = fragments.filter(
    (f) => f.y / uprightHeight > 0.08 && (f.y + f.height) / uprightHeight < 0.9,
  );
  const bodyFontSize = estimateBodyFontSize(
    coreFragments.length > 0 ? coreFragments : fragments,
  );
  const xyResult = segmentPageXYCut(fragments, uprightWidth, bodyFontSize);
  const columnCount = xyResult.columnCount;
  const orderedClusters: MutableCluster[] = [];
  for (const zone of xyResult.zones) {
    orderedClusters.push(
      ...clusterZoneFragments(
        zone.fragments,
        zone.width,
        zone.leftX,
        bodyFontSize,
        zone.column,
      ),
    );
  }

  const gaps: number[] = [];
  for (let i = 1; i < orderedClusters.length; i++) {
    const prev = orderedClusters[i - 1]!;
    const cur = orderedClusters[i]!;
    if (prev.column === cur.column) {
      const dy = cur.baselineY - prev.baselineY;
      if (dy > 0 && dy < bodyFontSize * 4) gaps.push(dy);
    }
  }
  gaps.sort((a, b) => a - b);
  const medianLineStep =
    gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)]! : bodyFontSize * 1.45;

  const rawLines = orderedClusters.map((cluster, idx) => {
    const box = computeBox(
      cluster.fragments,
      cluster.dropCapFragment,
      uprightWidth,
      uprightHeight,
    );
    const text = joinLineText(cluster.fragments, cluster.dropCapFragment);
    return {
      idx,
      box,
      text,
      baselineY: round2(cluster.baselineY),
      fontSize: round2(cluster.fontSize),
      column: cluster.column,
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
    const prev = i > 0 ? rawLines[i - 1]! : null;
    const topRatio = cur.box.y / uprightHeight;
    const bottomRatio = (cur.box.y + cur.box.height) / uprightHeight;

    let role: LineRole = 'body';
    // Band-based header/footer detection catches multi-line & 2-column running headers/footers
    if (
      topRatio <= 0.075 &&
      cur.fontSize <= bodyFontSize * 1.02 &&
      cur.text.length <= 90
    ) {
      role = 'header';
    } else if (
      bottomRatio >= 0.915 &&
      (PAGE_NUMBER_RE.test(cur.text) ||
        (cur.fontSize <= bodyFontSize * 0.95 && cur.text.length <= 75))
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

    const startsParagraph =
      !prev ||
      prev.column !== cur.column ||
      role === 'heading' ||
      cur.hasDropCap ||
      cur.baselineY - prev.baselineY >= medianLineStep * 1.42;

    const clusterFrags = orderedClusters[i]?.fragments ?? [];
    const isMono =
      clusterFrags.length > 0 &&
      clusterFrags.every((f) => /courier|mono|consolas|menlo|code/i.test(f.fontName));
    const isCaptionStart = CAPTION_START_RE.test(cur.text);
    const isEquation = EQUATION_SYM_RE.test(cur.text) && cur.text.length <= 95;

    let blockId: string | undefined;
    const prevLine = i > 0 ? lines[i - 1] : undefined;
    const closeVertically =
      prevLine !== undefined &&
      prevLine.column === cur.column &&
      cur.baselineY - prevLine.baselineY <= medianLineStep * 1.35;

    if (isMono) {
      blockId =
        closeVertically && prevLine?.blockId?.startsWith('code-')
          ? prevLine.blockId
          : `code-${i}`;
    } else if (isCaptionStart) {
      blockId = `caption-${i}`;
    } else if (
      closeVertically &&
      prevLine?.blockId?.startsWith('caption-') &&
      cur.fontSize <= bodyFontSize * 0.96
    ) {
      blockId = prevLine.blockId;
    } else if (isEquation) {
      blockId =
        closeVertically && prevLine?.blockId?.startsWith('eq-')
          ? prevLine.blockId
          : `eq-${i}`;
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
      column: cur.column,
      navigable,
      hasSuperscript: cur.hasSuperscript,
      hasDropCap: cur.hasDropCap,
      startsParagraph,
      ...(blockId ? { blockId } : {}),
      fragmentCount: cur.fragmentCount,
    });
  }

  const reliability = assessPageReliability(
    fragments,
    lines,
    uprightWidth,
    bodyFontSize,
    input.hasVisualContent ?? false,
    columnCount,
  );

  let contentBounds: BoundingBox | null = null;
  const boundLines = navigableLineIndices.length > 0
    ? navigableLineIndices.map((idx) => lines[idx]!)
    : lines;
  if (boundLines.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const l of boundLines) {
      minX = Math.min(minX, l.box.x);
      minY = Math.min(minY, l.box.y);
      maxX = Math.max(maxX, l.box.x + l.box.width);
      maxY = Math.max(maxY, l.box.y + l.box.height);
    }
    contentBounds = {
      x: round2(minX),
      y: round2(minY),
      width: round2(Math.max(1, maxX - minX)),
      height: round2(Math.max(1, maxY - minY)),
    };
  }

  return {
    pageNumber: input.pageNumber,
    width: uprightWidth,
    height: uprightHeight,
    rotation: input.rotation,
    bodyFontSize,
    columnCount,
    contentBounds,
    lines,
    navigableLineIndices,
    reliability,
  };
}
