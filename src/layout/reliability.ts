import type {
  NormalizedFragment,
  PageReliability,
  VisualLine,
} from '../types/layout.ts';

const RTL_CHAR_RE = /[\u0590-\u08FF\uFB1D-\uFEFC]/g;

/**
 * Classifies whether single-column automatic line detection is reliable on a
 * page, or whether the UI should inform the reader and offer the Manual Ruler.
 */
export function assessPageReliability(
  fragments: readonly NormalizedFragment[],
  lines: readonly VisualLine[],
  pageWidth: number,
  bodyFontSize: number,
  hasVisualContent = false,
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

  // Right-to-left text detection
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
        'Right-to-left text detected. Version 1 focuses on left-to-right single-column layouts; switch to the Manual Ruler for this page.',
      suggestManualRuler: true,
    };
  }

  // Group body fragments by line to inspect horizontal gaps for tables & columns
  const bodyLines = lines.filter((l) => l.role === 'body' || l.role === 'footnote');
  if (bodyLines.length >= 4) {
    const gapThreshold = Math.max(bodyFontSize * 1.6, 16);
    let multiCellRows = 0;
    let gutterHitLines = 0;
    const gutterCenters: number[] = [];

    for (const line of bodyLines) {
      const lineFrags = fragments
        .filter(
          (f) =>
            f.baselineY >= line.box.y - 2 &&
            f.baselineY <= line.box.y + line.box.height + 4,
        )
        .sort((a, b) => a.x - b.x);

      if (lineFrags.length < 2) continue;

      const gaps: Array<{ start: number; end: number; width: number }> = [];
      for (let i = 0; i < lineFrags.length - 1; i++) {
        const left = lineFrags[i]!;
        const right = lineFrags[i + 1]!;
        const gapWidth = right.x - (left.x + left.width);
        if (gapWidth >= gapThreshold) {
          gaps.push({
            start: left.x + left.width,
            end: right.x,
            width: gapWidth,
          });
        }
      }

      if (gaps.length >= 2) {
        multiCellRows += 1;
      }

      // Check for a central vertical gutter (30%..70% of page width)
      const centralGap = gaps.find((g) => {
        const mid = (g.start + g.end) / 2;
        return mid >= pageWidth * 0.3 && mid <= pageWidth * 0.7 && g.width >= 12;
      });
      if (centralGap && gaps.length === 1) {
        gutterHitLines += 1;
        gutterCenters.push((centralGap.start + centralGap.end) / 2);
      }
    }

    if (multiCellRows >= 3) {
      return {
        reliable: false,
        reason: 'table',
        message:
          'Dense table layout detected on this page. Use the Manual Ruler if line focus jumps across columns.',
        suggestManualRuler: true,
      };
    }

    if (gutterHitLines >= 4 && gutterCenters.length >= 4) {
      const avgGutter =
        gutterCenters.reduce((a, b) => a + b, 0) / gutterCenters.length;
      const maxSpread = Math.max(
        ...gutterCenters.map((c) => Math.abs(c - avgGutter)),
      );
      if (maxSpread <= pageWidth * 0.08) {
        return {
          reliable: false,
          reason: 'multi-column',
          message:
            'Two-column layout detected. Multi-column reading is planned for a future version; use the Manual Ruler on this page.',
          suggestManualRuler: true,
        };
      }
    }
  }

  return {
    reliable: true,
    reason: 'ok',
    message: null,
    suggestManualRuler: false,
  };
}
