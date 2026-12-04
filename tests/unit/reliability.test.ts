import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectPageLines } from '../../src/layout/index.ts';
import type { PageGeometryInput } from '../../src/types/layout.ts';

const extracted = JSON.parse(
  readFileSync(resolve(process.cwd(), 'fixtures/extracted-items.json'), 'utf-8'),
) as {
  edgeCases: PageGeometryInput[];
};

describe('assessPageReliability — unsupported layout detection', () => {
  it('flags two-column pages and suggests Manual Ruler', () => {
    const layout = detectPageLines({
      ...extracted.edgeCases[0]!,
      hasVisualContent: true,
    });
    expect(layout.reliability.reliable).toBe(false);
    expect(layout.reliability.reason).toBe('multi-column');
    expect(layout.reliability.suggestManualRuler).toBe(true);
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
