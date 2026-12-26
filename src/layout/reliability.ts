import type {
  NormalizedFragment,
  PageReliability,
  VisualLine,
} from '../types/layout.ts';

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/g;

/**
 * Classifies whether automatic line detection is reliable on a page.
 * Supports both single-column and segmented two-column prose (columnCount === 2).
 * Flags scanned, RTL, and dense 3+ column tables for the Manual Ruler.
 */
export function assessPageReliability(
  fragments: readonly NormalizedFragment[],
  lines: readonly VisualLine[],
  pageWidth: number,
  bodyFontSize: number,
  hasVisualContent = false,
  columnCount: 1 | 2 | 3 = 1,
): PageReliability {
  const totalChars = fragments.reduce((acc, f) => acc + f.text.trim().length, 0);

  if (totalChars === 0) {
    if (hasVisualContent) {
      return {
        reliable: false,
        reason: 'scanned',
        message:
          'This page appears to be scanned or image-only with no selectable text. Use the Manual Ruler to track lines.',
        suggestManualRuler: true,
      };
    }
    return {
      reliable: true,
      reason: 'blank',
      message: null,
      suggestManualRuler: false,
    };
  }

  const allText = fragments.map((f) => f.text).join('');
  const rtlMatches = allText.match(RTL_CHAR_RE)?.length ?? 0;
  const rtlFragments = fragments.filter((f) => f.dir === 'rtl').length;
  if (
    (totalChars >= 6 && rtlMatches / totalChars >= 0.3) ||
    (fragments.length >= 3 && rtlFragments / fragments.length >= 0.4)
  ) {
    return {
      reliable: false,
      reason: 'rtl',
      message:
        'Right-to-left text detected. Switch to the Manual Ruler for this page.',
      suggestManualRuler: true,
    };
  }

  // Two-column prose was cleanly segmented into left -> right reading order
  if (columnCount >= 2) {
    return {
      reliable: true,
      reason: 'ok',
      message: null,
      suggestManualRuler: false,
    };
  }

  const bodyLines = lines.filter((l) => l.role === 'body' || l.role === 'footnote');
  if (bodyLines.length >= 4) {
    const gapThreshold = Math.max(bodyFontSize * 1.6, 16);
    let multiCellRows = 0;

    for (const line of bodyLines) {
      const lineFrags = fragments
        .filter(
          (f) =>
            f.baselineY >= line.box.y - 2 &&
            f.baselineY <= line.box.y + line.box.height + 4,
        )
        .sort((a, b) => a.x - b.x);

      if (lineFrags.length < 3) continue;

      let gapCount = 0;
      for (let i = 0; i < lineFrags.length - 1; i++) {
        const left = lineFrags[i]!;
        const right = lineFrags[i + 1]!;
        if (right.x - (left.x + left.width) >= gapThreshold) {
          gapCount += 1;
        }
      }

      if (gapCount >= 2) {
        multiCellRows += 1;
      }
    }

    const tableRatio = multiCellRows / bodyLines.length;
    if (multiCellRows >= 4 && tableRatio >= 0.45 && pageWidth > 0) {
      return {
        reliable: false,
        reason: 'table',
        message:
          'Dense table layout detected on this page. Use the Manual Ruler if line focus jumps across columns.',
        suggestManualRuler: true,
      };
    }
  }

  return {
    reliable: true,
    reason: 'ok',
    message: null,
    suggestManualRuler: false,
  };
}
