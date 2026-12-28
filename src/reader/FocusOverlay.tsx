import React, { useEffect, useRef, useState } from 'react';
import type { VisualLine } from '../types/layout.ts';
import type { ClearLinesCount, FocusStyle, RulerTint } from '../types/reader.ts';

export interface FocusOverlayProps {
  lines: readonly VisualLine[];
  activeLineIndex: number;
  clearLines: ClearLinesCount;
  focusStyle?: FocusStyle;
  rulerTint?: RulerTint;
  keepBlocksTogether?: boolean;
  parafovealLookahead?: boolean;
  coolingTrail?: boolean;
  driftGuardActive?: boolean;
  maskNextLine?: boolean;
  isRapidStepping?: boolean;
  stepToken?: number;
  sweepDurationMs?: number | null;
  elasticOffsetPx?: number;
  scale: number;
  pageWidthPx: number;
  pageHeightPx: number;
  dimmingStrength: number;
  revealed: boolean;
  onChangeClearLines?: ((count: ClearLinesCount) => void) | undefined;
}

interface TrailRect {
  id: number;
  top: number;
  left: number;
  width: number;
  height: number;
}

interface WindowMetrics {
  top: number;
  bottom: number;
  left: number;
  right: number;
  activeTop: number;
  activeLeft: number;
  activeWidth: number;
  activeHeight: number;
  nextTop: number | null;
  nextBottom: number | null;
  nextLeft: number;
  nextRight: number;
  isColumnScoped: boolean;
  isParagraphStart: boolean;
  avgLineHeightPx: number;
}

export function computeClearWindowPx(
  lines: readonly VisualLine[],
  activeLineIndex: number,
  clearLines: ClearLinesCount,
  scale: number,
  pageWidthPx: number,
  pageHeightPx: number,
  keepBlocksTogether = true,
): WindowMetrics | null {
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
  let lineCount = 0;

  for (let i = startIdx; i <= endIdx; i++) {
    const line = lines[i];
    if (!line || line.column !== active.column) continue;
    minY = Math.min(minY, line.box.y);
    maxY = Math.max(maxY, line.box.y + line.box.height);
    minX = Math.min(minX, line.box.x);
    maxX = Math.max(maxX, line.box.x + line.box.width);
    lineCount += 1;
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

  // Locate the very next navigable line in the same column for parafoveal preview & recall mask
  let nextLine: VisualLine | null = null;
  for (let i = endIdx + 1; i < lines.length; i++) {
    const candidate = lines[i];
    if (!candidate) continue;
    if (candidate.column !== active.column) break;
    if (candidate.navigable) {
      nextLine = candidate;
      break;
    }
  }

  const nextTop = nextLine ? Math.max(bottom, nextLine.box.y * scale - padY * 0.5) : null;
  const nextBottom =
    nextLine && nextTop !== null
      ? Math.min(pageHeightPx, Math.max(nextTop + 10, (nextLine.box.y + nextLine.box.height) * scale + padY * 0.8))
      : null;

  const avgLineHeightPx = Math.max(
    14,
    lineCount > 0 ? (bottom - top) / lineCount : active.box.height * scale + padY * 2,
  );

  return {
    top,
    bottom,
    left,
    right,
    activeTop: Math.max(0, active.box.y * scale - padY * 0.6),
    activeLeft: Math.max(0, active.box.x * scale - padX * 0.4),
    activeWidth: Math.max(24, active.box.width * scale + padX * 0.8),
    activeHeight: Math.max(12, active.box.height * scale + padY * 1.2),
    nextTop,
    nextBottom,
    nextLeft: nextLine ? Math.max(0, nextLine.box.x * scale - padX * 0.35) : left,
    nextRight: nextLine
      ? Math.min(pageWidthPx, (nextLine.box.x + nextLine.box.width) * scale + padX * 0.35)
      : right,
    isColumnScoped,
    isParagraphStart: active.startsParagraph,
    avgLineHeightPx,
  };
}

function snapLinesFromHeight(heightPx: number, avgLineHeightPx: number): ClearLinesCount {
  const approx = heightPx / Math.max(14, avgLineHeightPx);
  if (approx < 2.15) return 1;
  if (approx < 4.15) return 3;
  return 5;
}

export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  lines,
  activeLineIndex,
  clearLines,
  focusStyle = 'dim',
  rulerTint = 'none',
  keepBlocksTogether = true,
  parafovealLookahead = true,
  coolingTrail = true,
  driftGuardActive = false,
  maskNextLine = false,
  isRapidStepping = false,
  stepToken = 0,
  sweepDurationMs = null,
  elasticOffsetPx = 0,
  scale,
  pageWidthPx,
  pageHeightPx,
  dimmingStrength,
  revealed,
  onChangeClearLines,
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

  // "Cooling Ink" fade trail: briefly keeps the previous 1–2 exited bands softly lighter
  const prevWinRef = useRef<{ top: number; bottom: number; left: number; width: number } | null>(null);
  const trailIdRef = useRef(0);
  const [trails, setTrails] = useState<TrailRect[]>([]);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    if (!coolingTrail || !win || revealed || isRapidStepping) {
      prevWinRef.current = win
        ? {
            top: win.top,
            bottom: win.bottom,
            left: win.left,
            width: Math.max(0, win.right - win.left),
          }
        : null;
      return;
    }

    const prev = prevWinRef.current;
    if (prev && Math.abs(prev.top - win.top) > 4) {
      const id = ++trailIdRef.current;
      setTrails((cur) => [
        ...cur.slice(-1),
        {
          id,
          top: prev.top,
          left: prev.left,
          width: prev.width,
          height: Math.max(8, prev.bottom - prev.top),
        },
      ]);
      const timer = window.setTimeout(() => {
        setTrails((cur) => cur.filter((t) => t.id !== id));
      }, 1250);
      prevWinRef.current = {
        top: win.top,
        bottom: win.bottom,
        left: win.left,
        width: Math.max(0, win.right - win.left),
      };
      return () => window.clearTimeout(timer);
    }

    prevWinRef.current = {
      top: win.top,
      bottom: win.bottom,
      left: win.left,
      width: Math.max(0, win.right - win.left),
    };
  }, [coolingTrail, revealed, isRapidStepping, win?.top, win?.bottom, win?.left, win?.right]);

  const startBlindDrag = (edge: 'top' | 'bottom') => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onChangeClearLines || !win) return;
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
    const startY = e.clientY;
    const startHeight = win.bottom - win.top;

    const onMove = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      // Moving top edge up or bottom edge down expands the clear window symmetrically
      const nextHeight = edge === 'bottom' ? startHeight + dy * 2 : startHeight - dy * 2;
      const snapped = snapLinesFromHeight(nextHeight, win.avgLineHeightPx);
      onChangeClearLines(snapped);
    };

    const onUp = () => {
      setDragActive(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const opacity = revealed ? 0 : dimmingStrength;

  // Structural "Squint" Peek: when Shift is held, briefly highlight headings/paragraph starts/captions
  const structuralHighlights =
    revealed && lines.length > 0 ? (
      <div className="focus-squint-layer" aria-hidden="true">
        {lines.map((line) => {
          const isHeading = line.role === 'heading';
          const isParaStart = line.startsParagraph && line.navigable;
          const isBlock = Boolean(line.blockId);
          if (!isHeading && !isParaStart && !isBlock) return null;
          return (
            <div
              key={line.index}
              className={
                isHeading
                  ? 'focus-squint-heading'
                  : isBlock
                    ? 'focus-squint-block'
                    : 'focus-squint-para'
              }
              style={{
                top: `${Math.max(0, line.box.y * scale - 2)}px`,
                left: `${Math.max(0, line.box.x * scale - (isHeading ? 6 : 8))}px`,
                width: `${isHeading ? line.box.width * scale + 12 : 4}px`,
                height: `${Math.max(8, line.box.height * scale + 4)}px`,
              }}
            />
          );
        })}
      </div>
    ) : null;

  if (!win) {
    if (focusStyle !== 'dim') return structuralHighlights;
    return (
      <>
        <div
          className="focus-scrim-full"
          aria-hidden="true"
          style={{ width: pageWidthPx, height: pageHeightPx, opacity }}
        />
        {structuralHighlights}
      </>
    );
  }

  const bandHeight = Math.max(0, win.bottom - win.top);
  const bandWidth = Math.max(0, win.right - win.left);

  // Spring-damped glide timing (0ms snap during rapid stepping, 130ms paragraph micro-detent, 90ms normal)
  const glideMs = isRapidStepping ? 0 : win.isParagraphStart ? 130 : 90;
  const layerStyle = {
    width: pageWidthPx,
    height: pageHeightPx,
    '--focus-glide-ms': `${glideMs}ms`,
    '--elastic-offset-y': `${elasticOffsetPx}px`,
  } as React.CSSProperties;

  const activeTickClass = `focus-active-tick ${
    win.isParagraphStart ? 'is-paragraph-start' : ''
  } ${driftGuardActive && !revealed ? 'is-drifting' : ''}`;

  const renderSweepCursor = () =>
    sweepDurationMs && !revealed ? (
      <div
        key={`sweep-${activeLineIndex}-${stepToken}`}
        className="focus-line-sweep"
        aria-hidden="true"
        style={
          {
            top: `${win.activeTop}px`,
            left: `${win.activeLeft}px`,
            width: `${win.activeWidth}px`,
            height: `${win.activeHeight}px`,
            '--sweep-duration': `${Math.max(350, sweepDurationMs)}ms`,
          } as React.CSSProperties
        }
      />
    ) : null;

  const renderRecallMask = () =>
    maskNextLine && !revealed && win.nextTop !== null && win.nextBottom !== null ? (
      <div
        className="focus-recall-mask"
        aria-hidden="true"
        data-testid="recall-mask"
        style={{
          top: `${win.nextTop}px`,
          left: `${win.nextLeft}px`,
          width: `${Math.max(40, win.nextRight - win.nextLeft)}px`,
          height: `${Math.max(12, win.nextBottom - win.nextTop)}px`,
        }}
      />
    ) : null;

  const renderBlindHandles = () =>
    onChangeClearLines && !revealed ? (
      <>
        <div
          className={`focus-blind-handle focus-blind-top ${dragActive ? 'is-dragging' : ''}`}
          style={{
            top: `${Math.max(0, win.top - 5)}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
          }}
          title="Drag edge to resize focus window (snaps to 1 / 3 / 5 lines)"
          onPointerDown={startBlindDrag('top')}
        />
        <div
          className={`focus-blind-handle focus-blind-bottom ${dragActive ? 'is-dragging' : ''}`}
          style={{
            top: `${Math.min(pageHeightPx - 10, win.bottom - 5)}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
          }}
          title="Drag edge to resize focus window (snaps to 1 / 3 / 5 lines)"
          onPointerDown={startBlindDrag('bottom')}
        />
      </>
    ) : null;

  // Reading Curtain: dims only past lines above the active line
  if (focusStyle === 'curtain') {
    return (
      <div
        className={`focus-overlay-layer ${isRapidStepping ? 'is-rapid' : ''}`}
        aria-hidden="true"
        data-testid="focus-overlay"
        style={layerStyle}
      >
        <div
          className="focus-scrim focus-scrim-top"
          style={{ height: `${win.top}px`, opacity }}
        />
        {renderSweepCursor()}
        <div
          key={`tick-${stepToken}`}
          className={activeTickClass}
          style={{
            left: `${Math.max(6, win.left + 4)}px`,
            top: `${win.activeTop}px`,
            height: `${win.activeHeight}px`,
            opacity: revealed ? 0 : 0.9,
          }}
        />
        {renderRecallMask()}
        {structuralHighlights}
      </div>
    );
  }

  if (focusStyle === 'highlight') {
    return (
      <div
        className={`focus-overlay-layer ${isRapidStepping ? 'is-rapid' : ''}`}
        aria-hidden="true"
        data-testid="focus-overlay"
        style={layerStyle}
      >
        <div
          className={`focus-highlight-band ${driftGuardActive && !revealed ? 'is-drifting' : ''}`}
          style={{
            top: `${win.top}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
            height: `${bandHeight}px`,
            opacity: revealed ? 0 : 1,
          }}
        />
        {renderSweepCursor()}
        {renderRecallMask()}
        {structuralHighlights}
      </div>
    );
  }

  if (focusStyle === 'underline') {
    return (
      <div
        className={`focus-overlay-layer ${isRapidStepping ? 'is-rapid' : ''}`}
        aria-hidden="true"
        data-testid="focus-overlay"
        style={layerStyle}
      >
        <div
          className={`focus-underline-bar ${driftGuardActive && !revealed ? 'is-drifting' : ''}`}
          style={{
            top: `${win.bottom}px`,
            left: `${win.left}px`,
            width: `${bandWidth}px`,
            opacity: revealed ? 0 : 0.92,
          }}
        />
        {renderSweepCursor()}
        {renderRecallMask()}
        {structuralHighlights}
      </div>
    );
  }

  // Asymmetric Parafoveal Dimming: past lines firm, active line clear, very next line gentle, rest firm
  const hasParafovealZone =
    parafovealLookahead && !maskNextLine && win.nextTop !== null && win.nextBottom !== null;
  const nextLineScrimOpacity = revealed ? 0 : Math.max(0.18, Math.round(dimmingStrength * 0.44 * 100) / 100);
  const belowStart = hasParafovealZone && win.nextBottom !== null ? win.nextBottom : win.bottom;

  return (
    <div
      className={`focus-overlay-layer ${isRapidStepping ? 'is-rapid' : ''}`}
      aria-hidden="true"
      data-testid="focus-overlay"
      style={layerStyle}
    >
      {/* Top (past) scrim — full firm dimming */}
      <div
        className="focus-scrim focus-scrim-top"
        style={{ height: `${win.top}px`, opacity }}
      />

      {/* Cooling Ink fade trail over just-exited line(s) */}
      {coolingTrail &&
        !revealed &&
        trails.map((trail) => (
          <div
            key={trail.id}
            className="focus-cooling-trail"
            style={{
              top: `${trail.top}px`,
              left: `${trail.left}px`,
              width: `${trail.width}px`,
              height: `${trail.height}px`,
            }}
          />
        ))}

      {/* Side column scrims for multi-column prose */}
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

      {/* Active focus window frame */}
      <div
        className={`focus-window-frame ${rulerTint !== 'none' ? `focus-tint-${rulerTint}` : ''} ${
          driftGuardActive && !revealed ? 'is-drifting' : ''
        }`}
        style={{
          top: `${win.top}px`,
          left: `${win.left}px`,
          width: `${bandWidth}px`,
          height: `${bandHeight}px`,
          opacity: revealed ? 0 : 1,
        }}
      />

      {renderSweepCursor()}

      {/* Left-edge return-sweep anchor pulse tick */}
      <div
        key={`tick-${stepToken}`}
        className={activeTickClass}
        style={{
          left: `${Math.max(4, win.left + (clearLines > 1 ? 4 : 3))}px`,
          top: `${win.activeTop}px`,
          height: `${win.activeHeight}px`,
          opacity: revealed ? 0 : 0.9,
        }}
      />

      {/* Parafoveal preview band: gently dimmed line N+1 so eyes plan the next jump naturally */}
      {hasParafovealZone && win.nextBottom !== null && (
        <div
          className="focus-scrim-parafoveal"
          data-testid="parafoveal-band"
          style={{
            top: `${win.bottom}px`,
            height: `${Math.max(0, win.nextBottom - win.bottom)}px`,
            opacity: nextLineScrimOpacity,
          }}
        />
      )}

      {/* Bottom scrim below parafoveal preview (or directly below window) */}
      <div
        className="focus-scrim focus-scrim-bottom"
        style={{
          top: `${belowStart}px`,
          height: `${Math.max(0, pageHeightPx - belowStart)}px`,
          opacity,
        }}
      />

      {renderRecallMask()}
      {renderBlindHandles()}
      {structuralHighlights}
    </div>
  );
};
