import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageLayout } from '../types/layout.ts';
import type { ClearLinesCount, DarkCanvasMode, FocusStyle, RulerTint } from '../types/reader.ts';
import { PageCanvas } from './PageCanvas.tsx';

export interface ReaderViewProps {
  doc: PDFDocumentProxy;
  pageCount: number;
  layouts: ReadonlyMap<number, PageLayout>;
  activePage: number;
  activeLineIndex: number;
  zoom: number;
  focusEnabled: boolean;
  focusStyle: FocusStyle;
  rulerTint: RulerTint;
  keepBlocksTogether: boolean;
  manualRulerEnabled: boolean;
  wheelStepsLine: boolean;
  followCursor: boolean;
  clearLines: ClearLinesCount;
  dimmingStrength: number;
  shiftRevealed: boolean;
  debugEnabled: boolean;
  themePageCanvas: boolean;
  darkCanvasMode: DarkCanvasMode;
  highlightedLinesByPage: ReadonlyMap<number, ReadonlySet<number>>;
  onJumpToLine: (pageNumber: number, lineIndex: number) => void;
  onStepLine: (direction: 1 | -1) => void;
}

const EMPTY_SET: ReadonlySet<number> = new Set();
const CANVAS_WINDOW_RADIUS = 2;
const DOM_WINDOW_RADIUS = 4;
const PAGE_GAP_PX = 24;
const RAPID_STEP_THRESHOLD_MS = 140;

export const ReaderView: React.FC<ReaderViewProps> = ({
  doc,
  pageCount,
  layouts,
  activePage,
  activeLineIndex,
  zoom,
  focusEnabled,
  focusStyle,
  rulerTint,
  keepBlocksTogether,
  manualRulerEnabled,
  wheelStepsLine,
  followCursor,
  clearLines,
  dimmingStrength,
  shiftRevealed,
  debugEnabled,
  themePageCanvas,
  darkCanvasMode,
  highlightedLinesByPage,
  onJumpToLine,
  onStepLine,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastWheelAt = useRef(0);
  const lastScrollStepAt = useRef(0);

  const windowStart = Math.max(1, activePage - DOM_WINDOW_RADIUS);
  const windowEnd = Math.min(pageCount, activePage + DOM_WINDOW_RADIUS);

  const getEstimatedPageHeightPx = (pageNum: number): number => {
    const layout = layouts.get(pageNum);
    return Math.round((layout?.height ?? 792) * zoom);
  };

  let topSpacerHeight = 0;
  for (let p = 1; p < windowStart; p++) {
    topSpacerHeight += getEstimatedPageHeightPx(p) + PAGE_GAP_PX;
  }

  let bottomSpacerHeight = 0;
  for (let p = windowEnd + 1; p <= pageCount; p++) {
    bottomSpacerHeight += getEstimatedPageHeightPx(p) + PAGE_GAP_PX;
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !wheelStepsLine || manualRulerEnabled) return;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaY) < 6) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastWheelAt.current < 75) return;
      lastWheelAt.current = now;
      onStepLine(event.deltaY > 0 ? 1 : -1);
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [wheelStepsLine, manualRulerEnabled, onStepLine]);

  // Prevent competing smooth-scroll animations when holding Down/Space rapidly
  useEffect(() => {
    if (manualRulerEnabled || followCursor) return;
    const container = containerRef.current;
    if (!container) return;

    const layout = layouts.get(activePage);
    const activeLine = layout?.lines[activeLineIndex];
    if (!activeLine) return;

    const pageEl = container.querySelector<HTMLElement>(
      `[data-page-number="${activePage}"]`,
    );
    if (!pageEl) return;

    const lineCenterInPage =
      (activeLine.box.y + activeLine.box.height / 2) * zoom;
    const targetScrollTop =
      pageEl.offsetTop + lineCenterInPage - container.clientHeight * 0.42;

    const now = performance.now();
    const isRapidStepping = now - lastScrollStepAt.current < RAPID_STEP_THRESHOLD_MS;
    lastScrollStepAt.current = now;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: prefersReducedMotion || isRapidStepping ? 'auto' : 'smooth',
    });
  }, [activePage, activeLineIndex, zoom, layouts, manualRulerEnabled, followCursor]);

  const mountedPages: number[] = [];
  for (let p = windowStart; p <= windowEnd; p++) {
    mountedPages.push(p);
  }

  return (
    <main
      ref={containerRef}
      className="reader-viewport"
      tabIndex={0}
      aria-label="PDF document reader"
    >
      <div className="reader-pages-stack">
        {topSpacerHeight > 0 && (
          <div
            aria-hidden="true"
            style={{ height: `${topSpacerHeight}px`, width: '1px' }}
          />
        )}
        {mountedPages.map((pageNumber) => {
          const shouldRenderCanvas =
            Math.abs(pageNumber - activePage) <= CANVAS_WINDOW_RADIUS;
          return (
            <PageCanvas
              key={pageNumber}
              doc={doc}
              pageNumber={pageNumber}
              layout={layouts.get(pageNumber) ?? null}
              zoom={zoom}
              shouldRenderCanvas={shouldRenderCanvas}
              isActivePage={pageNumber === activePage}
              activeLineIndex={pageNumber === activePage ? activeLineIndex : null}
              focusEnabled={focusEnabled}
              focusStyle={focusStyle}
              rulerTint={rulerTint}
              keepBlocksTogether={keepBlocksTogether}
              manualRulerEnabled={manualRulerEnabled}
              followCursor={followCursor}
              clearLines={clearLines}
              dimmingStrength={dimmingStrength}
              shiftRevealed={shiftRevealed}
              debugEnabled={debugEnabled}
              themePageCanvas={themePageCanvas}
              darkCanvasMode={darkCanvasMode}
              highlightedLineIndices={highlightedLinesByPage.get(pageNumber) ?? EMPTY_SET}
              onJumpToLine={onJumpToLine}
            />
          );
        })}
        {bottomSpacerHeight > 0 && (
          <div
            aria-hidden="true"
            style={{ height: `${bottomSpacerHeight}px`, width: '1px' }}
          />
        )}
      </div>
    </main>
  );
};
