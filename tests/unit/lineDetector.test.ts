import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectPageLines } from '../../src/layout/index.ts';
import type { PageGeometryInput } from '../../src/types/layout.ts';

interface GroundTruthLine {
  text: string;
  role: string;
  navigable: boolean;
  hasSuperscript?: boolean;
  hasDropCap?: boolean;
}

interface GroundTruthPage {
  pageNumber: number;
  reliable: boolean;
  reason: string;
  lines: GroundTruthLine[];
}

const fixturesDir = resolve(process.cwd(), 'fixtures');
const extracted = JSON.parse(
  readFileSync(resolve(fixturesDir, 'extracted-items.json'), 'utf-8'),
) as {
  singleColumnBook: PageGeometryInput[];
  edgeCases: PageGeometryInput[];
};
const groundTruth = JSON.parse(
  readFileSync(resolve(fixturesDir, 'ground-truth.json'), 'utf-8'),
) as {
  singleColumnBook: GroundTruthPage[];
  edgeCases: Array<{
    pageNumber: number;
    expectedReason: string;
    expectedLineCount?: number;
  }>;
};

describe('detectPageLines — single-column book accuracy', () => {
  it('achieves >= 98% line detection accuracy against hand-labelled fixture pages', () => {
    let totalExpectedLines = 0;
    let matchedLines = 0;

    for (let i = 0; i < groundTruth.singleColumnBook.length; i++) {
      const gtPage = groundTruth.singleColumnBook[i]!;
      const rawPage = extracted.singleColumnBook[i]!;
      const layout = detectPageLines({
        ...rawPage,
        hasVisualContent: rawPage.items.length > 0,
      });

      expect(layout.reliability.reason).toBe(gtPage.reason);
      expect(layout.lines.length).toBe(gtPage.lines.length);

      for (let j = 0; j < gtPage.lines.length; j++) {
        totalExpectedLines += 1;
        const expected = gtPage.lines[j]!;
        const actual = layout.lines[j];
        if (!actual) continue;

        const textMatches =
          actual.text.replace(/\s+/g, ' ').trim() ===
          expected.text.replace(/\s+/g, ' ').trim();
        const roleMatches = actual.role === expected.role;
        const navMatches = actual.navigable === expected.navigable;

        if (textMatches && roleMatches && navMatches) {
          matchedLines += 1;
        }
      }
    }

    const accuracy = totalExpectedLines > 0 ? matchedLines / totalExpectedLines : 0;
    expect(accuracy).toBeGreaterThanOrEqual(0.98);
  });

  it('absorbs inline superscripts into parent lines without creating phantom lines', () => {
    const p1 = detectPageLines({
      ...extracted.singleColumnBook[0]!,
      hasVisualContent: true,
    });
    const supLines = p1.lines.filter((l) => l.hasSuperscript);
    expect(supLines.length).toBe(2);
    expect(supLines[0]?.text).toContain('course.1');
    expect(supLines[1]?.text).toContain('context.2');
  });

  it('attaches drop caps to line 1 without merging line 2 into line 1', () => {
    const p1 = detectPageLines({
      ...extracted.singleColumnBook[0]!,
      hasVisualContent: true,
    });
    const dropCapLine = p1.lines.find((l) => l.hasDropCap);
    expect(dropCapLine).toBeDefined();
    expect(dropCapLine?.text).toBe(
      'The eye moves in quick saccades across a printed line,',
    );
    const nextLine = p1.lines[dropCapLine!.index + 1];
    expect(nextLine?.text).toBe(
      'pausing only briefly before returning to the left margin.',
    );
  });

  it('normalizes 90-degree rotated pages and mixed-size landscape pages cleanly', () => {
    const landscapePage = detectPageLines({
      ...extracted.edgeCases[2]!,
      hasVisualContent: true,
    });
    expect(landscapePage.reliability.reliable).toBe(true);
    expect(landscapePage.lines.length).toBe(3);

    const rotatedSynthetic = detectPageLines({
      pageNumber: 4,
      width: 612,
      height: 792,
      rotation: 90,
      hasVisualContent: true,
      items: [
        // Real PDF items on a 90° clockwise-rotated page carry a counter-rotated
        // transform [0, 12, -12, 0, tx, ty] so they render horizontally upright
        // after composing with the viewport matrix [0, 1, 1, 0, 0, 0].
        {
          str: 'Rotated line one',
          width: 120,
          height: 12,
          transform: [0, 12, -12, 0, 100, 120],
        },
        {
          str: 'Rotated line two',
          width: 120,
          height: 12,
          transform: [0, 12, -12, 0, 122, 120],
        },
        // Vertical axis label in upright space (should be filtered out)
        {
          str: 'Y-AXIS',
          width: 40,
          height: 10,
          transform: [10, 0, 0, 10, 40, 50],
        },
      ],
    });
    expect(rotatedSynthetic.lines.length).toBe(2);
    expect(rotatedSynthetic.lines[0]?.text).toBe('Rotated line one');
    expect(rotatedSynthetic.lines[1]?.text).toBe('Rotated line two');
  });
});
