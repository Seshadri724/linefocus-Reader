import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PageLayout } from '../types/layout.ts';
import type { ClearLinesCount, DarkCanvasMode, FocusStyle, RulerTint } from '../types/reader.ts';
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
  focusStyle: FocusStyle;
  rulerTint: RulerTint;
  keepBlocksTogether: boolean;
  manualRulerEnabled: boolean;
  followCursor: boolean;
  clearLines: ClearLinesCount;
  dimmingStrength: number;
  shiftRevealed: boolean;
  debugEnabled: boolean;
  themePageCanvas: boolean;
  darkCanvasMode: DarkCanvasMode;
  parafovealLookahead?: boolean;
  coolingTrail?: boolean;
  driftGuardActive?: boolean;
  maskNextLine?: boolean;
  isRapidStepping?: boolean;
  stepToken?: number;
  sweepDurationMs?: number | null;
  elasticOffsetPx?: number;
  onChangeClearLines?: (count: ClearLinesCount) => void;
  highlightedLineIndices: ReadonlySet<number>;
  onJumpToLine: (pageNumber: number, lineIndex: number) => void;
}

function findClosestLineIndex(
  layout: PageLayout,
  xPt: number,
  yPt: number,
): number {
  let closestIdx = -1;
  let bestScore = Infinity;

  for (const line of layout.lines) {
    const centerY = line.box.y + line.box.height / 2;
    const dy = Math.abs(centerY - yPt);
    const inX =
      xPt >= line.box.x - 16 && xPt <= line.box.x + line.box.width + 16;
    const score = dy + (inX ? 0 : 120);
    if (score < bestScore) {
      bestScore = score;
      closestIdx = line.index;
    }
  }
  return closestIdx;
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
  focusStyle,
  rulerTint,
  keepBlocksTogether,
  manualRulerEnabled,
  followCursor,
  clearLines,
  dimmingStrength,
  shiftRevealed,
  debugEnabled,
  themePageCanvas,
  darkCanvasMode,
  parafovealLookahead = true,
  coolingTrail = true,
  driftGuardActive = false,
  maskNextLine = false,
  isRapidStepping = false,
  stepToken = 0,
  sweepDurationMs = null,
  elasticOffsetPx = 0,
  onChangeClearLines,
  highlightedLineIndices,
  onJumpToLine,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const lastHoverIdx = useRef<number>(-1);
  const widthPx = Math.round((layout?.width ?? 612) * zoom);
  const heightPx = Math.round((layout?.height ?? 792) * zoom);

  useEffect(() => {
    const canvas = canvasRef.current;
    const textLayerEl = textLayerRef.current;
    if (!canvas) return;

    if (!shouldRenderCanvas) {
      canvas.width = 0;
      canvas.height = 0;
      if (textLayerEl) textLayerEl.replaceChildren();
      return;
    }

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayerCancel: (() => void) | null = null;

    const renderPage = async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({ scale: zoom });
        const renderViewport = page.getViewport({ scale: zoom * dpr });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx || cancelled) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
          canvas,
        });
        await renderTask.promise;

        // Render PDF.js native TextLayer for exact glyph-metric text selection & screen readers
        if (textLayerEl && !cancelled) {
          textLayerEl.replaceChildren();
          textLayerEl.style.setProperty('--scale-factor', String(zoom));
          const pdfjsLib = await import('pdfjs-dist');
          if (cancelled) return;
          if ('TextLayer' in pdfjsLib && typeof pdfjsLib.TextLayer === 'function') {
            const tl = new pdfjsLib.TextLayer({
              textContentSource: page.streamTextContent(),
              container: textLayerEl,
              viewport: cssViewport,
            });
            textLayerCancel = () => tl.cancel();
            await tl.render();
          }
        }
      } catch (err) {
        if (
          !cancelled &&
          (err as { name?: string })?.name !== 'RenderingCancelledException' &&
          (err as { name?: string })?.name !== 'AbortException'
        ) {
          console.error(`Failed to render page ${pageNumber}`, err);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) renderTask.cancel();
      if (textLayerCancel) textLayerCancel();
    };
  }, [doc, pageNumber, zoom, shouldRenderCanvas]);

  const handlePageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;

    if (!layout || layout.lines.length === 0 || manualRulerEnabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const xPt = (event.clientX - rect.left) / zoom;
    const yPt = (event.clientY - rect.top) / zoom;
    const closestIdx = findClosestLineIndex(layout, xPt, yPt);
    if (closestIdx >= 0) {
      onJumpToLine(pageNumber, closestIdx);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!followCursor || manualRulerEnabled || !layout || layout.lines.length === 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const xPt = (event.clientX - rect.left) / zoom;
    const yPt = (event.clientY - rect.top) / zoom;
    const closestIdx = findClosestLineIndex(layout, xPt, yPt);
    if (closestIdx >= 0 && closestIdx !== lastHoverIdx.current) {
      lastHoverIdx.current = closestIdx;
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
      onPointerMove={handlePointerMove}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`pdf-page-canvas ${themePageCanvas ? `pdf-page-canvas-${darkCanvasMode}` : ''}`}
      />
      <div
        ref={textLayerRef}
        role="group"
        className="textLayer pdf-text-layer"
        data-testid={`text-layer-p${pageNumber}`}
        aria-label={`Text content of page ${pageNumber}`}
      />
      {highlightedLineIndices.size > 0 && layout && (
        <div className="pdf-search-highlights" aria-hidden="true">
          {layout.lines
            .filter((line) => highlightedLineIndices.has(line.index))
            .map((line) => (
              <div
                key={line.index}
                className="pdf-search-match-box"
                style={{
                  left: `${line.box.x * zoom}px`,
                  top: `${line.box.y * zoom}px`,
                  width: `${line.box.width * zoom}px`,
                  height: `${line.box.height * zoom}px`,
                }}
              />
            ))}
        </div>
      )}
      {showFocusOnPage && (
        <FocusOverlay
          lines={layout?.lines ?? []}
          activeLineIndex={isActivePage && activeLineIndex !== null ? activeLineIndex : -1}
          clearLines={clearLines}
          focusStyle={focusStyle}
          rulerTint={rulerTint}
          keepBlocksTogether={keepBlocksTogether}
          parafovealLookahead={parafovealLookahead}
          coolingTrail={coolingTrail}
          driftGuardActive={isActivePage && driftGuardActive}
          maskNextLine={isActivePage && maskNextLine}
          isRapidStepping={isRapidStepping}
          stepToken={isActivePage ? stepToken : 0}
          sweepDurationMs={isActivePage ? sweepDurationMs : null}
          elasticOffsetPx={isActivePage ? elasticOffsetPx : 0}
          scale={zoom}
          pageWidthPx={widthPx}
          pageHeightPx={heightPx}
          dimmingStrength={dimmingStrength}
          revealed={shiftRevealed}
          onChangeClearLines={isActivePage ? onChangeClearLines : undefined}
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
