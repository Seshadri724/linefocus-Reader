import React, { useEffect, useRef } from 'react';

export interface ManualRulerProps {
  enabled: boolean;
  /** Viewport vertical ratio from 0.08 to 0.92. */
  yRatio: number;
  /** Clear band height in CSS pixels. */
  heightPx: number;
  dimmingStrength: number;
  revealed: boolean;
  onChangeYRatio: (ratio: number) => void;
  onChangeHeightPx: (height: number) => void;
}

/**
 * Full-viewport Manual Ruler fallback for scanned, two-column, table, or RTL
 * pages. Follows pointer dragging or Up/Down keyboard stepping and supports
 * adjustable band height via drag handle or '[' / ']' keys.
 */
export const ManualRuler: React.FC<ManualRulerProps> = ({
  enabled,
  yRatio,
  heightPx,
  dimmingStrength,
  revealed,
  onChangeYRatio,
  onChangeHeightPx,
}) => {
  const dragMode = useRef<'move' | 'resize' | null>(null);
  const startY = useRef(0);
  const startHeight = useRef(heightPx);

  useEffect(() => {
    if (!enabled) return;

    const onPointerMove = (e: PointerEvent) => {
      if (dragMode.current === 'move') {
        const ratio = Math.min(
          0.92,
          Math.max(0.08, e.clientY / Math.max(1, window.innerHeight)),
        );
        onChangeYRatio(ratio);
      } else if (dragMode.current === 'resize') {
        const delta = e.clientY - startY.current;
        const nextHeight = Math.min(240, Math.max(20, startHeight.current + delta));
        onChangeHeightPx(nextHeight);
      }
    };

    const onPointerUp = () => {
      dragMode.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [enabled, onChangeHeightPx, onChangeYRatio]);

  if (!enabled) return null;

  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const centerY = yRatio * viewportH;
  const topPx = Math.max(0, centerY - heightPx / 2);
  const bottomPx = Math.min(viewportH, topPx + heightPx);
  const opacity = revealed ? 0 : dimmingStrength;

  return (
    <div
      className="manual-ruler-root"
      role="region"
      aria-label="Manual reading ruler"
      data-testid="manual-ruler"
    >
      <div
        className="manual-ruler-scrim"
        style={{ top: 0, height: `${topPx}px`, opacity }}
      />
      <div
        className="manual-ruler-band"
        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      >
        <button
          type="button"
          className="manual-ruler-handle manual-ruler-move"
          aria-label="Drag to move manual ruler vertically"
          title="Drag to move ruler (or use Up/Down keys)"
          onPointerDown={(e) => {
            e.preventDefault();
            dragMode.current = 'move';
          }}
        >
          Move
        </button>
        <button
          type="button"
          className="manual-ruler-handle manual-ruler-resize"
          aria-label="Drag to resize manual ruler height"
          title="Drag to resize height (or press [ and ])"
          onPointerDown={(e) => {
            e.preventDefault();
            dragMode.current = 'resize';
            startY.current = e.clientY;
            startHeight.current = heightPx;
          }}
        >
          {Math.round(heightPx)}px
        </button>
      </div>
      <div
        className="manual-ruler-scrim"
        style={{
          top: `${bottomPx}px`,
          height: `${Math.max(0, viewportH - bottomPx)}px`,
          opacity,
        }}
      />
    </div>
  );
};
