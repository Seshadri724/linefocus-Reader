import React from 'react';
import type { HeatSpot } from '../types/reader.ts';

export interface AmbientEdgeRibbonProps {
  visible: boolean;
  progressRatio: number;
  minutesLeft: number | null;
  pageNumber: number;
  pageCount: number;
  heatSpots: readonly HeatSpot[];
  onJumpToHeatSpot: (pageNumber: number, lineIndex: number) => void;
}

/**
 * Razor-thin 2px ambient reading progress ribbon along the viewport edge.
 * Turns abstract page counts into real-pace "minutes left" (time-blindness aid)
 * and renders subtle clickable hairline heat-ghosts where you paused or re-read.
 */
export const AmbientEdgeRibbon: React.FC<AmbientEdgeRibbonProps> = ({
  visible,
  progressRatio,
  minutesLeft,
  pageNumber,
  pageCount,
  heatSpots,
  onJumpToHeatSpot,
}) => {
  if (!visible) return null;

  const pct = Math.round(Math.min(1, Math.max(0, progressRatio)) * 100);
  const etaLabel =
    minutesLeft === null
      ? `${pct}% · p.${pageNumber}/${pageCount}`
      : minutesLeft < 1
        ? `<1 min left · ${pct}%`
        : `~${Math.round(minutesLeft)} min left · ${pct}%`;

  return (
    <aside
      className="ambient-edge-ribbon"
      aria-label={`Reading progress: ${etaLabel}`}
      data-testid="ambient-edge-ribbon"
    >
      <div className="ambient-edge-track">
        <div
          className="ambient-edge-fill"
          style={{ height: `${Math.max(1, pct)}%` }}
        />
        {heatSpots.map((spot) => (
          <button
            key={spot.key}
            type="button"
            className="ambient-heat-ghost"
            style={{ top: `${Math.min(99, Math.max(1, spot.progressRatio * 100))}%` }}
            title={`p.${spot.pageNumber}: ${spot.text}`}
            aria-label={`Jump back to paused line on page ${spot.pageNumber}`}
            onClick={() => onJumpToHeatSpot(spot.pageNumber, spot.lineIndex)}
          />
        ))}
      </div>
      <div className="ambient-eta-pill" aria-hidden="true">
        {etaLabel}
      </div>
    </aside>
  );
};
