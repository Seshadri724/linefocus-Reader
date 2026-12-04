import React from 'react';
import type { VisualLine } from '../types/layout.ts';
import type { ClearLinesCount } from '../types/reader.ts';

export interface FocusOverlayProps {
  lines: readonly VisualLine[];
  activeLineIndex: number;
  clearLines: ClearLinesCount;
  scale: number;
  pageWidthPx: number;
  pageHeightPx: number;
  dimmingStrength: number;
  revealed: boolean;
}

/**
 * Computes the clear vertical window [topPx, bottomPx] centered on the active
 * line for 1, 3, or 5 clear lines, with subtle vertical padding so ascenders
 * and descenders stay completely sharp.
 */
export function computeClearWindowPx(
  lines: readonly VisualLine[],
  activeLineIndex: number,
  clearLines: ClearLinesCount,
  scale: number,
  pageHeightPx: number,
): { top: number; bottom: number; activeTop: number; activeHeight: number } | null {
  const active = lines[activeLineIndex];
  if (!active) return null;

  const radius = Math.floor(clearLines / 2);
  const startIdx = Math.max(0, activeLineIndex - radius);
  const endIdx = Math.min(lines.length - 1, activeLineIndex + radius);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = startIdx; i <= endIdx; i++) {
    const line = lines[i];
    if (!line) continue;
    minY = Math.min(minY, line.box.y);
    maxY = Math.max(maxY, line.box.y + line.box.height);
  }

  const padY = Math.max(3, active.fontSize * 0.22) * scale;
  const top = Math.max(0, minY * scale - padY);
  const bottom = Math.min(pageHeightPx, maxY * scale + padY);

  return {
    top,
    bottom,
    activeTop: Math.max(0, active.box.y * scale - padY * 0.6),
    activeHeight: Math.max(12, active.box.height * scale + padY * 1.2),
  };
}

/**
 * Dimming scrim over a single page with a crisp, non-blurred cutout window
 * over the active 1, 3, or 5 lines. Uses pure CSS geometry (no canvas redraw)
 * so line stepping stays well under 50 ms.
 */
export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  lines,
  activeLineIndex,
  clearLines,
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
    pageHeightPx,
  );

  const opacity = revealed ? 0 : dimmingStrength;

  if (!win) {
    return (
      <div
        className="focus-scrim-full"
        aria-hidden="true"
        style={{
          width: pageWidthPx,
          height: pageHeightPx,
          opacity,
        }}
      />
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
        style={{
          height: `${win.top}px`,
          opacity,
        }}
      />
      <div
        className="focus-window-frame"
        style={{
          top: `${win.top}px`,
          height: `${Math.max(0, win.bottom - win.top)}px`,
          opacity: revealed ? 0 : 1,
        }}
      />
      {clearLines > 1 && (
        <div
          className="focus-active-tick"
          style={{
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
