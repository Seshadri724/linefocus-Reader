import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectPageLines } from '../../src/layout/index.ts';
import type { PageGeometryInput, RawTextItem } from '../../src/types/layout.ts';

const extracted = JSON.parse(
  readFileSync(resolve(process.cwd(), 'fixtures/extracted-items.json'), 'utf-8'),
) as {
  edgeCases: PageGeometryInput[];
};

describe('assessPageReliability — unsupported layout detection', () => {
  it('segments two-column pages into true left-then-right reading order', () => {
    const layout = detectPageLines({
      ...extracted.edgeCases[0]!,
      hasVisualContent: true,
    });
    expect(layout.reliability.reliable).toBe(true);
    expect(layout.reliability.reason).toBe('ok');
    expect(layout.columnCount).toBe(2);
    expect(layout.lines).toHaveLength(13);
    expect(layout.lines[0]?.text).toBe('Two-Column Layout Sample');
    expect(layout.lines[0]?.column).toBe('full');
    expect(layout.lines[1]?.text).toContain('Left column line one');
    expect(layout.lines[1]?.column).toBe('left');
    expect(layout.lines[7]?.text).toContain('Right column line one');
    expect(layout.lines[7]?.column).toBe('right');
  });

  it('flags dense table pages and suggests Manual Ruler', () => {
    const layout = detectPageLines({
      ...extracted.edgeCases[1]!,
      hasVisualContent: true,
    });
    expect(layout.reliability.reliable).toBe(false);
    expect(layout.reliability.reason).toBe('table');
    expect(layout.reliability.suggestManualRuler).toBe(true);
  });

  it('does NOT false-positive a single-column arXiv title page with a top author grid as a table', () => {
    const items: RawTextItem[] = [
      // Title
      { str: 'Attention Is All You Need', width: 240, height: 18, transform: [18, 0, 0, 18, 186, 730] },
      // 3-row multi-column author grid (like arXiv:1706.03762 page 1)
      { str: 'Author One', width: 70, height: 10, transform: [10, 0, 0, 10, 72, 695] },
      { str: 'Author Two', width: 70, height: 10, transform: [10, 0, 0, 10, 220, 695] },
      { str: 'Author Three', width: 75, height: 10, transform: [10, 0, 0, 10, 380, 695] },
      { str: 'Google Brain', width: 70, height: 10, transform: [10, 0, 0, 10, 72, 681] },
      { str: 'Google Brain', width: 70, height: 10, transform: [10, 0, 0, 10, 220, 681] },
      { str: 'Google Research', width: 85, height: 10, transform: [10, 0, 0, 10, 380, 681] },
      { str: 'a@example.org', width: 75, height: 9, transform: [9, 0, 0, 9, 72, 668] },
      { str: 'b@example.org', width: 75, height: 9, transform: [9, 0, 0, 9, 220, 668] },
      { str: 'c@example.org', width: 75, height: 9, transform: [9, 0, 0, 9, 380, 668] },
      // Single-column abstract & introduction below (10 body lines)
      ...Array.from({ length: 10 }, (_, idx) => ({
        str: `Single column abstract line ${idx + 1} discussing sequence transduction models.`,
        width: 440,
        height: 11,
        transform: [11, 0, 0, 11, 72, 620 - idx * 16] as [number, number, number, number, number, number],
      })),
    ];

    const layout = detectPageLines({
      pageNumber: 1,
      width: 612,
      height: 792,
      rotation: 0,
      hasVisualContent: true,
      items,
    });
    expect(layout.reliability.reliable).toBe(true);
    expect(layout.reliability.reason).toBe('ok');
  });

  it('distinguishes scanned pages from truly blank pages', () => {
    const scanned = detectPageLines({
      ...extracted.edgeCases[4]!,
      hasVisualContent: true,
    });
    expect(scanned.reliability.reason).toBe('scanned');
    expect(scanned.reliability.suggestManualRuler).toBe(true);

    const blank = detectPageLines({
      ...extracted.edgeCases[4]!,
      hasVisualContent: false,
    });
    expect(blank.reliability.reason).toBe('blank');
    expect(blank.reliability.suggestManualRuler).toBe(false);
  });

  it('flags right-to-left pages and suggests Manual Ruler', () => {
    const rtlLayout = detectPageLines({
      pageNumber: 1,
      width: 612,
      height: 792,
      rotation: 0,
      hasVisualContent: true,
      items: [
        {
          str: 'مرحبا بكم في هذا الكتاب الطويل',
          dir: 'rtl',
          width: 220,
          height: 12,
          transform: [12, 0, 0, 12, 320, 700],
        },
      ],
    });
    expect(rtlLayout.reliability.reliable).toBe(false);
    expect(rtlLayout.reliability.reason).toBe('rtl');
    expect(rtlLayout.reliability.suggestManualRuler).toBe(true);
  });
});
