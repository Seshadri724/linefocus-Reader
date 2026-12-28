import { describe, expect, it } from 'vitest';
import { computeClearWindowPx } from '../../src/reader/FocusOverlay.tsx';
import {
  estimateExpectedDwellMs,
  estimateMinutesLeft,
} from '../../src/reader/useReadingRhythm.ts';
import type { VisualLine } from '../../src/types/layout.ts';

function makeLine(index: number, y: number, startsParagraph = false): VisualLine {
  return {
    index,
    navigableIndex: index,
    pageNumber: 1,
    text: `Line number ${index + 1} with sample words for reading rhythm.`,
    box: { x: 72, y, width: 460, height: 14 },
    baselineY: y + 11,
    fontSize: 12,
    role: 'body',
    column: 'full',
    navigable: true,
    hasSuperscript: false,
    hasDropCap: false,
    startsParagraph,
    fragmentCount: 1,
  };
}

describe('Reading rhythm helpers', () => {
  it('computes expected dwell from fallback WPM and rolling pace', () => {
    const fallback = estimateExpectedDwellMs(12, null, 240);
    expect(fallback).toBe(3000);

    const paced = estimateExpectedDwellMs(11, 20, 240);
    expect(paced).toBe(3000);

    const longLine = estimateExpectedDwellMs(22, 20, 240);
    expect(longLine).toBeGreaterThan(paced);
  });

  it('estimates minutes remaining and document progress ratio', () => {
    const initial = estimateMinutesLeft(1, 10, 0, 30, null, 30);
    expect(initial.minutesLeft).toBeNull();
    expect(initial.progressRatio).toBeGreaterThan(0);
    expect(initial.progressRatio).toBeLessThan(0.1);

    const active = estimateMinutesLeft(2, 10, 14, 30, 30, 30);
    // 15 lines left on page 2 + 8*30 = 255 lines @ 30 lines/min = 8.5 min
    expect(active.minutesLeft).toBe(8.5);
    expect(active.progressRatio).toBeCloseTo(0.15, 2);
  });
});

describe('computeClearWindowPx — parafoveal & paragraph metadata', () => {
  it('identifies the next navigable line for parafoveal dimming and recall mask', () => {
    const lines = [makeLine(0, 100, true), makeLine(1, 120), makeLine(2, 140)];
    const win = computeClearWindowPx(lines, 0, 1, 1, 612, 792, true);
    expect(win).not.toBeNull();
    expect(win!.isParagraphStart).toBe(true);
    expect(win!.nextTop).not.toBeNull();
    expect(win!.nextBottom).not.toBeNull();
    expect(win!.nextTop!).toBeGreaterThanOrEqual(win!.bottom);
    expect(win!.nextBottom!).toBeGreaterThan(win!.nextTop!);
  });

  it('returns null nextTop/nextBottom on the last line of the page', () => {
    const lines = [makeLine(0, 100), makeLine(1, 120)];
    const win = computeClearWindowPx(lines, 1, 1, 1, 612, 792, true);
    expect(win).not.toBeNull();
    expect(win!.nextTop).toBeNull();
    expect(win!.nextBottom).toBeNull();
  });
});
