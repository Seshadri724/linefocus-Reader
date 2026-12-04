import React from 'react';
import type { PageLayout } from '../types/layout.ts';

export interface DebugOverlayProps {
  layout: PageLayout;
  scale: number;
  activeLineIndex: number | null;
}

const ROLE_COLORS: Record<string, string> = {
  header: '#7c3aed',
  heading: '#0284c7',
  body: '#16a34a',
  footnote: '#d97706',
  footer: '#6b7280',
};

/**
 * Phase 1 Debug View: renders every detected line bounding box, baseline,
 * index, role, superscript/drop-cap markers, and page reliability status.
 */
export const DebugOverlay: React.FC<DebugOverlayProps> = ({
  layout,
  scale,
  activeLineIndex,
}) => {
  return (
    <div
      className="debug-overlay-layer"
      data-testid={`debug-overlay-p${layout.pageNumber}`}
      aria-label={`Line detection debug overlay for page ${layout.pageNumber}`}
    >
      <div className="debug-page-badge">
        P{layout.pageNumber} · {layout.lines.length} lines (
        {layout.navigableLineIndices.length} nav) · body {layout.bodyFontSize}pt
        · {layout.reliability.reason}
      </div>
      {layout.lines.map((line) => {
        const color = ROLE_COLORS[line.role] ?? '#16a34a';
        const isActive = activeLineIndex === line.index;
        return (
          <div
            key={line.index}
            className="debug-line-box"
            data-line-index={line.index}
            data-line-role={line.role}
            style={{
              left: `${line.box.x * scale}px`,
              top: `${line.box.y * scale}px`,
              width: `${line.box.width * scale}px`,
              height: `${line.box.height * scale}px`,
              borderColor: color,
              backgroundColor: isActive ? `${color}28` : `${color}10`,
            }}
          >
            <span
              className="debug-line-tag"
              style={{ backgroundColor: color }}
            >
              #{line.index} {line.role}
              {line.hasSuperscript ? ' +sup' : ''}
              {line.hasDropCap ? ' +drop' : ''}
            </span>
            <div
              className="debug-baseline"
              style={{
                top: `${Math.max(0, (line.baselineY - line.box.y) * scale)}px`,
                backgroundColor: color,
              }}
            />
          </div>
        );
      })}
    </div>
  );
};
