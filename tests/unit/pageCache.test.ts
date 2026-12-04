import { describe, expect, it } from 'vitest';
import { BoundedPageCanvasCache } from '../../src/pdf/pageCache.ts';

describe('BoundedPageCanvasCache', () => {
  it('caps rendered canvas count and zeroes evicted canvas dimensions', () => {
    const cache = new BoundedPageCanvasCache<{ width: number; height: number }>(3);
    const canvases = new Map<number, { width: number; height: number }>();

    for (let page = 1; page <= 10; page++) {
      const c = { width: 1200, height: 1600 };
      canvases.set(page, c);
      cache.set(page, '1.25', c);
    }

    expect(cache.size).toBe(3);
    expect(cache.keys()).toEqual([8, 9, 10]);

    // Evicted canvases must have backing buffers released
    for (let page = 1; page <= 7; page++) {
      expect(canvases.get(page)).toEqual({ width: 0, height: 0 });
    }
  });

  it('prunes canvases outside the active page window', () => {
    const cache = new BoundedPageCanvasCache<{ width: number; height: number }>(5);
    for (let page = 1; page <= 5; page++) {
      cache.set(page, '1.0', { width: 800, height: 1000 });
    }
    const evicted = cache.pruneOutsideWindow(5, 1);
    expect(evicted).toEqual([1, 2, 3]);
    expect(cache.keys()).toEqual([4, 5]);
  });
});
