import type { LineColumn, NormalizedFragment } from '../types/layout.ts';

export interface XYColumnZone {
  column: LineColumn;
  leftX: number;
  width: number;
  fragments: NormalizedFragment[];
}

export interface XYCutResult {
  columnCount: 1 | 2 | 3;
  zones: XYColumnZone[];
}

/**
 * Finds clean vertical whitespace valleys across a band of fragments.
 * Supports symmetric 2-column, asymmetric 2-column (e.g. Tufte sidebar + main),
 * and 3-column magazine/newsletter layouts, while rejecting dense tabular rows.
 */
function findVerticalValleys(
  fragments: readonly NormalizedFragment[],
  minX: number,
  maxX: number,
  bodyFontSize: number,
): number[] {
  const spanWidth = maxX - minX;
  if (fragments.length < 6 || spanWidth < 180) return [];

  // Reject dense multi-cell tables (short tabular cells across >= 4 rows)
  const rowTol = Math.max(4, bodyFontSize * 0.45);
  const rows: NormalizedFragment[][] = [];
  const byY = [...fragments].sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
  for (const f of byY) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0]!.baselineY - f.baselineY) <= rowTol) {
      last.push(f);
    } else {
      rows.push([f]);
    }
  }

  let tabularRows = 0;
  for (const row of rows) {
    if (row.length < 3) continue;
    const avgFragW = row.reduce((acc, f) => acc + f.width, 0) / row.length;
    if (avgFragW < spanWidth * 0.17) {
      tabularRows += 1;
    }
  }
  if (tabularRows >= 4 && tabularRows / Math.max(1, rows.length) >= 0.45) {
    return [];
  }

  // Build 1D horizontal coverage intervals (1pt resolution)
  const res = 2; // 2pt bins for speed
  const binCount = Math.max(1, Math.ceil(spanWidth / res));
  const bins = new Uint16Array(binCount);

  for (const f of fragments) {
    // Ignore truly full-width spanning barriers (>= 72% page width) during valley search,
    // while keeping wide main columns in asymmetric sidebar + main layouts (~55-68%).
    if (f.width >= spanWidth * 0.72) continue;
    const b0 = Math.max(0, Math.floor((f.x - minX) / res));
    const b1 = Math.min(binCount - 1, Math.ceil((f.x + f.width - minX) / res));
    for (let b = b0; b <= b1; b++) {
      bins[b] = (bins[b] ?? 0) + 1;
    }
  }

  const minValleyBins = Math.max(6, Math.ceil(Math.max(bodyFontSize * 1.25, 13) / res));
  const valleys: Array<{ mid: number; width: number }> = [];

  let runStart = -1;
  for (let b = 0; b < binCount; b++) {
    if (bins[b] === 0) {
      if (runStart === -1) runStart = b;
    } else {
      if (runStart !== -1) {
        const len = b - runStart;
        const startX = minX + runStart * res;
        const endX = minX + b * res;
        // Ignore outer page margins
        if (
          len >= minValleyBins &&
          startX > minX + spanWidth * 0.14 &&
          endX < maxX - spanWidth * 0.14
        ) {
          valleys.push({ mid: (startX + endX) / 2, width: endX - startX });
        }
        runStart = -1;
      }
    }
  }

  if (valleys.length === 0) return [];

  // Keep up to 2 widest valleys (supporting 2-column and 3-column layouts)
  valleys.sort((a, b) => b.width - a.width);
  const chosen = valleys
    .slice(0, 2)
    .map((v) => v.mid)
    .sort((a, b) => a - b);

  // Verify every resulting column has meaningful content (>= 3 fragments)
  const edges = [minX, ...chosen, maxX];
  for (let i = 0; i < edges.length - 1; i++) {
    const cLeft = edges[i]!;
    const cRight = edges[i + 1]!;
    const count = fragments.filter((f) => {
      const cx = f.x + f.width / 2;
      return f.width < spanWidth * 0.72 && cx >= cLeft && cx < cRight;
    }).length;
    if (count < 3) {
      // Drop weak split and retry with single best valley if we had 2
      if (chosen.length === 2) {
        const single = valleys[0]!.mid;
        const lCount = fragments.filter(
          (f) => f.width < spanWidth * 0.72 && f.x + f.width / 2 < single,
        ).length;
        const rCount = fragments.filter(
          (f) => f.width < spanWidth * 0.72 && f.x + f.width / 2 >= single,
        ).length;
        return lCount >= 3 && rCount >= 3 ? [single] : [];
      }
      return [];
    }
  }

  return chosen;
}

/**
 * Recursive XY-Cut column & vertical-band segmenter.
 * Splits full-width barriers (titles, abstracts, figure captions) horizontally
 * and partitions multi-column regions (symmetric 2-col, asymmetric sidebar + main,
 * or 3-col magazine layouts) in exact top-to-bottom, left-to-right reading order.
 */
export function segmentPageXYCut(
  fragments: readonly NormalizedFragment[],
  pageWidth: number,
  bodyFontSize: number,
): XYCutResult {
  const valleys = findVerticalValleys(fragments, 0, pageWidth, bodyFontSize);
  if (valleys.length === 0) {
    return {
      columnCount: 1,
      zones: [
        {
          column: 'full',
          leftX: 0,
          width: pageWidth,
          fragments: [...fragments],
        },
      ],
    };
  }

  const columnCount: 1 | 2 | 3 = valleys.length === 2 ? 3 : 2;
  const colNames: LineColumn[] =
    columnCount === 3 ? ['left', 'center', 'right'] : ['left', 'right'];

  // Identify full-width spanning barriers (crossing at least one valley substantially)
  const minSpanWidth = pageWidth * 0.34;
  const barriers: NormalizedFragment[] = [];
  const colFrags: NormalizedFragment[] = [];

  for (const f of fragments) {
    const fRight = f.x + f.width;
    const crossesValley = valleys.some((v) => f.x < v - 22 && fRight > v + 22);
    if (f.width >= minSpanWidth && crossesValley) {
      barriers.push(f);
    } else {
      colFrags.push(f);
    }
  }

  // Promote isolated top titles/headers sitting cleanly above all non-left columns
  const nonLeft = colFrags.filter((f) => f.x + f.width / 2 >= valleys[0]!);
  const nonLeftMinY =
    nonLeft.length > 0
      ? Math.min(...nonLeft.map((f) => f.baselineY))
      : Infinity;

  const bodyColFrags: NormalizedFragment[] = [];
  for (const f of colFrags) {
    if (
      f.baselineY < nonLeftMinY - bodyFontSize * 1.3 &&
      f.fontSize >= bodyFontSize * 1.1
    ) {
      barriers.push(f);
    } else {
      bodyColFrags.push(f);
    }
  }

  // Group barrier fragments into horizontal bands by Y proximity
  barriers.sort((a, b) => a.baselineY - b.baselineY);
  const barrierBands: Array<{ top: number; bottom: number; frags: NormalizedFragment[] }> = [];
  for (const b of barriers) {
    const prev = barrierBands[barrierBands.length - 1];
    if (prev && b.y <= prev.bottom + bodyFontSize * 0.8) {
      prev.frags.push(b);
      prev.top = Math.min(prev.top, b.y);
      prev.bottom = Math.max(prev.bottom, b.y + b.height);
    } else {
      barrierBands.push({ top: b.y, bottom: b.y + b.height, frags: [b] });
    }
  }

  const zones: XYColumnZone[] = [];
  const edges = [0, ...valleys, pageWidth];
  let prevBottom = -Infinity;

  function emitMultiColBand(minY: number, maxY: number): void {
    const slice = bodyColFrags.filter(
      (f) => f.baselineY > minY && f.baselineY <= maxY,
    );
    if (slice.length === 0) return;
    for (let i = 0; i < edges.length - 1; i++) {
      const leftX = edges[i]!;
      const rightX = edges[i + 1]!;
      const colItems = slice.filter((f) => {
        const cx = f.x + f.width / 2;
        return i === edges.length - 2
          ? cx >= leftX
          : cx >= leftX && cx < rightX;
      });
      if (colItems.length > 0) {
        zones.push({
          column: colNames[i] ?? 'full',
          leftX,
          width: rightX - leftX,
          fragments: colItems,
        });
      }
    }
  }

  for (const band of barrierBands) {
    emitMultiColBand(prevBottom, band.top);
    zones.push({
      column: 'full',
      leftX: 0,
      width: pageWidth,
      fragments: band.frags,
    });
    prevBottom = band.bottom;
  }
  emitMultiColBand(prevBottom, Infinity);

  return { columnCount, zones };
}
