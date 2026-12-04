import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PageLayout } from '../types/layout.ts';
import type { ClearLinesCount } from '../types/reader.ts';
import { FocusOverlay } from './FocusOverlay.tsx';
import { DebugOverlay } from '../debug/DebugOverlay.tsx';

export interface PageCanvasProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  layout: PageLayout | null;
  zoom: number;
  shouldRenderCanvas: boolean;
  isActivePage: boolean;
  activeLineIndex: number | null;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  clearLines: ClearLinesCount;
  dimmingStrength: number;
  shiftRevealed: boolean;
  debugEnabled: boolean;
  themePageCanvas: boolean;
  onJumpToLine: (pageNumber: number, lineIndex: number) => void;
}

export const PageCanvas: React.FC<PageCanvasProps> = ({
  doc,
  pageNumber,
  layout,
  zoom,
  shouldRenderCanvas,
  isActivePage,
  activeLineIndex,
  focusEnabled,
  manualRulerEnabled,
  clearLines,
  dimmingStrength,
  shiftRevealed,
  debugEnabled,
  themePageCanvas,
  onJumpToLine,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const widthPx = Math.round((layout?.width ?? 612) * zoom);
  const heightPx = Math.round((layout?.height ?? 792) * zoom);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!shouldRenderCanvas) {
      // Explicitly release backing memory when page leaves the active window
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom * dpr });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx || cancelled) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          console.error(`Failed to render page ${pageNumber}`, err);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [doc, pageNumber, zoom, shouldRenderCanvas]);

  const handlePageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!layout || layout.lines.length === 0 || manualRulerEnabled) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const clickY = (event.clientY - rect.top) / zoom;

    let closestIdx = -1;
    let bestDist = Infinity;

    for (const line of layout.lines) {
      const center = line.box.y + line.box.height / 2;
      const dist = Math.abs(center - clickY);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = line.index;
      }
    }

    if (closestIdx >= 0) {
      onJumpToLine(pageNumber, closestIdx);
    }
  };

  const showFocusOnPage = focusEnabled && !manualRulerEnabled;

  return (
    <section
      className="pdf-page-shell"
      data-page-number={pageNumber}
      data-testid={`pdf-page-${pageNumber}`}
      aria-label={`Page ${pageNumber}`}
      style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
      onClick={handlePageClick}
    >
      <canvas
        ref={canvasRef}
        className={`pdf-page-canvas ${themePageCanvas ? 'pdf-page-canvas-themed' : ''}`}
      />
      {showFocusOnPage && (
        <FocusOverlay
          lines={layout?.lines ?? []}
          activeLineIndex={isActivePage && activeLineIndex !== null ? activeLineIndex : -1}
          clearLines={clearLines}
          scale={zoom}
          pageWidthPx={widthPx}
          pageHeightPx={heightPx}
          dimmingStrength={dimmingStrength}
          revealed={shiftRevealed}
        />
      )}
      {debugEnabled && layout && (
        <DebugOverlay
          layout={layout}
          scale={zoom}
          activeLineIndex={isActivePage ? activeLineIndex : null}
        />
      )}
    </section>
  );
};
