import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectPageLines } from '../../src/layout/index.ts';
import type { PageGeometryInput, PageLayout } from '../../src/types/layout.ts';

const extracted = JSON.parse(
  readFileSync(resolve(process.cwd(), 'fixtures/extracted-items.json'), 'utf-8'),
) as {
  singleColumnBook: PageGeometryInput[];
  edgeCases: PageGeometryInput[];
};

function assertInvariants(layout: PageLayout) {
  const seen = new Set<string>();
  for (let i = 0; i < layout.lines.length; i++) {
    const line = layout.lines[i]!;
    expect(line.index).toBe(i);
    expect(line.box.width).toBeGreaterThan(0);
    expect(line.box.height).toBeGreaterThan(0);
    expect(line.box.x).toBeGreaterThanOrEqual(0);
    expect(line.box.y).toBeGreaterThanOrEqual(0);
    expect(line.box.x + line.box.width).toBeLessThanOrEqual(layout.width + 1);
    expect(line.box.y + line.box.height).toBeLessThanOrEqual(layout.height + 1);

    const key = `${Math.round(line.baselineY)}:${line.text}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
  }
}

describe('Layout Engine Property Invariants', () => {
  it('holds geometric & ordering invariants across all fixture pages', () => {
    for (const page of [...extracted.singleColumnBook, ...extracted.edgeCases]) {
      const layout = detectPageLines({
        ...page,
        hasVisualContent: page.items.length > 0,
      });
      assertInvariants(layout);
    }
  });

  it('normalizes PDF ligatures and deduplicates faux-bold overlapping glyphs', () => {
    const layout = detectPageLines({
      pageNumber: 1,
      width: 612,
      height: 792,
      rotation: 0,
      hasVisualContent: true,
      items: [
        {
          str: 'Efﬁcient ﬂow of ofﬁcial work',
          width: 180,
          height: 12,
          transform: [12, 0, 0, 12, 72, 700],
        },
        // Faux-bold duplicate stamp offset by 0.4pt
        {
          str: 'Efﬁcient ﬂow of ofﬁcial work',
          width: 180,
          height: 12,
          transform: [12, 0, 0, 12, 72.4, 700],
        },
      ],
    });
    expect(layout.lines).toHaveLength(1);
    expect(layout.lines[0]?.text).toBe('Efficient flow of official work');
    assertInvariants(layout);
  });
});
