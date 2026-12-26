import React from 'react';
import type { VisualLine } from '../types/layout.ts';
import type { ClearLinesCount, FocusStyle, RulerTint } from '../types/reader.ts';

export interface FocusOverlayProps {
  lines: readonly VisualLine[];
  activeLineIndex: number;
  clearLines: ClearLinesCount;
  focusStyle?: FocusStyle;
  rulerTint?: RulerTint;
  keepBlocksTogether?: boolean;
  scale: number;
  pageWidthPx: number;
  pageHeightPx: number;
  dimmingStrength: number;
  revealed: boolean;
}

export function computeClearWindowPx(
  lines: readonly VisualLine[],
  activeLineIndex: number,
  clearLines: ClearLinesCount,
  scale: number,
  pageWidthPx: number,
  pageHeightPx: number,
  keepBlocksTogether = true,
): {
  top: number;
  bottom: number;
  left: number;
  right: number;
  activeTop: number;
  activeHeight: number;
  isColumnScoped: boolean;
} | null {
  const active = lines[activeLineIndex];
  if (!active) return null;

  const radius = Math.floor(clearLines / 2);
  let startIdx = Math.max(0, activeLineIndex - radius);
  let endIdx = Math.min(lines.length - 1, activeLineIndex + radius);

  if (keepBlocksTogether && active.blockId) {
    while (startIdx > 0 && lines[startIdx - 1]?.blockId === active.blockId) {
      startIdx -= 1;
    }
    while (endIdx < lines.length - 1 && lines[endIdx + 1]?.blockId === active.blockId) {
      endIdx += 1;
    }
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;

  for (let i = startIdx; i <= endIdx; i++) {
    const line = lines[i];
    if (!line || line.column !== active.column) continue;
    minY = Math.min(minY, line.box.y);
    maxY = Math.max(maxY, line.box.y + line.box.height);
    minX = Math.min(minX, line.box.x);
    maxX = Math.max(maxX, line.box.x + line.box.width);
  }

  const padY = Math.max(3, active.fontSize * 0.22) * scale;
  const padX = Math.max(8, active.fontSize * 0.6) * scale;
  const top = Math.max(0, minY * scale - padY);
  const bottom = Math.min(pageHeightPx, maxY * scale + padY);
  const isColumnScoped = active.column !== 'full';

  const left = isColumnScoped ? Math.max(0, minX * scale - padX) : 0;
  const right = isColumnScoped
    ? Math.min(pageWidthPx, maxX * scale + padX)
    : pageWidthPx;

  return {
    top,
    bottom,
    left,
    right,
    activeTop: Math.max(0, active.box.y * scale - padY * 0.6),
    activeHeight: Math.max(12, active.box.height * scale + padY * 1.2),
    isColumnScoped,
  };
}

export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  lines,
  activeLineIndex,
  clearLines,
  focusStyle = 'dim',
  rulerTint = 'none',
  keepBlocksTogether = true,
  scale,
  pageWidthPx,
  pageHeightPx,
  dimmingStrength,
  revealed,
}) => {
  const win = computeClearWindowPx(
    lines,
    activeLineIndex,
    clearLines,
    scale,
    pageWidthPx,
    pageHeightPx,
    keepBlocksTogether,
  );

  const opacity = revealed ? 0 : dimmingStrength;

  if (!win) {
    if (focusStyle !== 'dim') return null;
    return (
      <div
        className="focus-scrim-full"
        aria-hidden="true"
        style={{ width: pageWidthPx, height: pageHeightPx, opacity }}
      />
    );
  }

  const bandHeight = Math.max(0, win.bottom - win.top);
  const bandWidth = Math.max(0, win.right - win.left);

  // Reading Curtain: dims only past lines above the active line, leaving upcoming text visible
  if (focusStyle === 'curtain') {
    return (
      <div
        className="focus-overlay-layer"
        aria-hidden="true"
        data-testid="focus-overlay"
        style={{ width: pageWidthPx, height: pageHeightPx }}
      >
        <div
          className="focus-scrim focus-scrim-top"
          style={{ height: `${win.top}px`, opacity }}
        />
        <div
          className="focus-active-tick"
          style={{
            left: `${Math.max(6, win.left + 4)}px`,
            top: `${win.activeTop}px`,
            height: `${win.activeHeight}px`,
            opacity: revealed ? 0 : 0.85,
          }}
        />
      </div>
    );
  }

  if (focusStyle === 'highlight') {
    return (
      <div
        className="focus-overlay-layer"
        aria-hidden="true"
        data-testid="focus-overlay"
        style={{ width: pageWidthPx, height: pageHeightPx }}
      >
        <div
          className="focus-highlight-band"
          style={{
            top: `${win.top}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
            height: `${bandHeight}px`,
            opacity: revealed ? 0 : 1,
          }}
        />
      </div>
    );
  }

  if (focusStyle === 'underline') {
    return (
      <div
        className="focus-overlay-layer"
        aria-hidden="true"
        data-testid="focus-overlay"
        style={{ width: pageWidthPx, height: pageHeightPx }}
      >
        <div
          className="focus-underline-bar"
          style={{
            top: `${win.bottom}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
            opacity: revealed ? 0 : 0.9,
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="focus-overlay-layer"
      aria-hidden="true"
      data-testid="focus-overlay"
      style={{ width: pageWidthPx, height: pageHeightPx }}
    >
      <div
        className="focus-scrim focus-scrim-top"
        style={{ height: `${win.top}px`, opacity }}
      />
      {win.isColumnScoped && win.left > 0 && (
        <div
          className="focus-scrim-side"
          style={{
            top: `${win.top}px`,
            height: `${bandHeight}px`,
            left: 0,
            width: `${win.left}px`,
            opacity,
          }}
        />
      )}
      {win.isColumnScoped && win.right < pageWidthPx && (
        <div
          className="focus-scrim-side"
          style={{
            top: `${win.top}px`,
            height: `${bandHeight}px`,
            left: `${win.right}px`,
            width: `${Math.max(0, pageWidthPx - win.right)}px`,
            opacity,
          }}
        />
      )}
      <div
        className={`focus-window-frame ${rulerTint !== "none" ? `focus-tint-${rulerTint}` : ""}`}
        style={{
          top: `${win.top}px`,
          left: `${win.left}px`,
          width: `${bandWidth}px`,
          height: `${bandHeight}px`,
          opacity: revealed ? 0 : 1,
        }}
      />
      {clearLines > 1 && (
        <div
          className="focus-active-tick"
          style={{
            left: `${Math.max(6, win.left + 4)}px`,
            top: `${win.activeTop}px`,
            height: `${win.activeHeight}px`,
            opacity: revealed ? 0 : 0.85,
          }}
        />
      )}
      <div
        className="focus-scrim focus-scrim-bottom"
        style={{
          top: `${win.bottom}px`,
          height: `${Math.max(0, pageHeightPx - win.bottom)}px`,
          opacity,
        }}
      />
    </div>
  );
};
