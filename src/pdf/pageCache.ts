export interface CachedPageEntry<TCanvas = HTMLCanvasElement> {
  pageNumber: number;
  zoomKey: string;
  canvas: TCanvas;
  lastUsedAt: number;
}

/**
 * Bounded LRU cache for rendered PDF page canvases.
 * Guarantees memory never grows without limit on 300+ page documents by
 * evicting least-recently-used pages and zeroing out their backing buffers.
 */
export class BoundedPageCanvasCache<
  TCanvas extends { width: number; height: number } = HTMLCanvasElement,
> {
  private readonly maxEntries: number;
  private readonly entries = new Map<number, CachedPageEntry<TCanvas>>();
  private tick = 0;

  constructor(maxEntries = 5) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get(pageNumber: number, zoomKey: string): TCanvas | null {
    const entry = this.entries.get(pageNumber);
    if (!entry || entry.zoomKey !== zoomKey) {
      return null;
    }
    entry.lastUsedAt = ++this.tick;
    return entry.canvas;
  }

  set(pageNumber: number, zoomKey: string, canvas: TCanvas): number[] {
    const existing = this.entries.get(pageNumber);
    if (existing && existing.canvas !== canvas) {
      this.releaseCanvas(existing.canvas);
    }

    this.entries.set(pageNumber, {
      pageNumber,
      zoomKey,
      canvas,
      lastUsedAt: ++this.tick,
    });

    return this.evictIfNeeded(pageNumber);
  }

  /**
   * Keeps only pages within [centerPage - radius, centerPage + radius].
   */
  pruneOutsideWindow(centerPage: number, radius = 2): number[] {
    const evicted: number[] = [];
    for (const [pageNumber, entry] of this.entries.entries()) {
      if (Math.abs(pageNumber - centerPage) > radius) {
        this.releaseCanvas(entry.canvas);
        this.entries.delete(pageNumber);
        evicted.push(pageNumber);
      }
    }
    return evicted;
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      this.releaseCanvas(entry.canvas);
    }
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  keys(): number[] {
    return Array.from(this.entries.keys()).sort((a, b) => a - b);
  }

  private evictIfNeeded(protectedPage: number): number[] {
    const evicted: number[] = [];
    while (this.entries.size > this.maxEntries) {
      let oldestKey: number | null = null;
      let oldestTick = Infinity;

      for (const [pageNumber, entry] of this.entries.entries()) {
        if (pageNumber === protectedPage) continue;
        if (entry.lastUsedAt < oldestTick) {
          oldestTick = entry.lastUsedAt;
          oldestKey = pageNumber;
        }
      }

      if (oldestKey === null) break;
      const victim = this.entries.get(oldestKey);
      if (victim) {
        this.releaseCanvas(victim.canvas);
      }
      this.entries.delete(oldestKey);
      evicted.push(oldestKey);
    }
    return evicted;
  }

  private releaseCanvas(canvas: TCanvas): void {
    canvas.width = 0;
    canvas.height = 0;
  }
}
