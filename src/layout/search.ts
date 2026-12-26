import type { PageLayout } from '../types/layout.ts';

export interface CrossLineMatch {
  pageNumber: number;
  /** Primary line index to focus when jumping to this match. */
  lineIndex: number;
  /** All visual line indices spanned by this match (for multi-line highlighting). */
  spannedLineIndices: number[];
}

/**
 * Searches across consecutive lines on a page so multi-word phrases wrapped
 * across line breaks (and hyphenated words like "trans-\nformer") match and
 * highlight every spanned VisualLine.
 */
export function findCrossLineMatches(
  layout: PageLayout,
  rawQuery: string,
): CrossLineMatch[] {
  const needle = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ');
  if (needle.length === 0 || layout.lines.length === 0) return [];

  const spans: Array<{ lineIndex: number; start: number; end: number }> = [];
  let joined = '';

  for (let i = 0; i < layout.lines.length; i++) {
    const line = layout.lines[i]!;
    let text = line.text.trim();
    if (!text) continue;

    // Join hyphenated line endings directly to the start of the next line
    const endsHyphen = /[A-Za-z]-$/.test(text);
    if (endsHyphen) {
      text = text.slice(0, -1);
    }

    if (joined.length > 0 && !joined.endsWith(' ') && !spans[spans.length - 1]?.end) {
      joined += ' ';
    }

    const start = joined.length;
    joined += text.toLowerCase();
    const end = joined.length;
    spans.push({ lineIndex: line.index, start, end });

    if (!endsHyphen) {
      joined += ' ';
    }
  }

  const matches: CrossLineMatch[] = [];
  let searchFrom = 0;

  while (searchFrom < joined.length) {
    const idx = joined.indexOf(needle, searchFrom);
    if (idx === -1) break;
    const matchEnd = idx + needle.length;

    const spanned = spans
      .filter((s) => s.end > idx && s.start < matchEnd)
      .map((s) => s.lineIndex);

    if (spanned.length > 0) {
      const firstLine = spanned[0]!;
      const prev = matches[matches.length - 1];
      // Avoid emitting duplicate entries for the exact same primary line
      if (!prev || prev.lineIndex !== firstLine) {
        matches.push({
          pageNumber: layout.pageNumber,
          lineIndex: firstLine,
          spannedLineIndices: spanned,
        });
      }
    }

    searchFrom = idx + Math.max(1, needle.length);
  }

  return matches;
}
