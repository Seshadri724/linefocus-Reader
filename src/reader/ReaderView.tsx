import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageLayout } from '../types/layout.ts';
import type { ClearLinesCount } from '../types/reader.ts';
import { PageCanvas } from './PageCanvas.tsx';

export interface ReaderViewProps {
  doc: PDFDocumentProxy;
  pageCount: number;
  layouts: ReadonlyMap<number, PageLayout>;
  activePage: number;
  activeLineIndex: number;
  zoom: number;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  clearLines: ClearLinesCount;
  dimmingStrength: number;
  shiftRevealed: boolean;
  debugEnabled: boolean;
  themePageCanvas: boolean;
  onJumpToLine: (pageNumber: number, lineIndex: number) => void;
}

const RENDER_WINDOW_RADIUS = 2; // Keeps at most 5 canvases rendered at any time

export const ReaderView: React.FC<ReaderViewProps> = ({
  doc,
  pageCount,
  layouts,
  activePage,
  activeLineIndex,
  zoom,
  focusEnabled,
  manualRulerEnabled,
  clearLines,
  dimmingStrength,
  shiftRevealed,
  debugEnabled,
  themePageCanvas,
  onJumpToLine,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Keep the active line slightly above vertical center (~42% from viewport top)
  useEffect(() => {
    if (manualRulerEnabled) return;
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

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    container.scrollTo({
      top: Math.max(0, targetScrollTop),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activePage, activeLineIndex, zoom, layouts, manualRulerEnabled]);

  const pageNumbers = Array.from({ length: pageCount }, (_, i) => i + 1);

  return (
    <main
      ref={containerRef}
      className="reader-viewport"
      tabIndex={0}
      aria-label="PDF document reader"
    >
      <div className="reader-pages-stack">
        {pageNumbers.map((pageNumber) => {
          const shouldRenderCanvas =
            Math.abs(pageNumber - activePage) <= RENDER_WINDOW_RADIUS;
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
              manualRulerEnabled={manualRulerEnabled}
              clearLines={clearLines}
              dimmingStrength={dimmingStrength}
              shiftRevealed={shiftRevealed}
              debugEnabled={debugEnabled}
              themePageCanvas={themePageCanvas}
              onJumpToLine={onJumpToLine}
            />
          );
        })}
      </div>
    </main>
  );
};
