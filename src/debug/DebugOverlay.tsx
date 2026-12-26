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

function exportAnonymizedGeometry(layout: PageLayout): void {
  const anonymized = {
    pageNumber: layout.pageNumber,
    width: layout.width,
    height: layout.height,
    rotation: layout.rotation,
    bodyFontSize: layout.bodyFontSize,
    columnCount: layout.columnCount,
    reliability: layout.reliability,
    lines: layout.lines.map((l) => ({
      index: l.index,
      role: l.role,
      column: l.column,
      navigable: l.navigable,
      hasSuperscript: l.hasSuperscript,
      hasDropCap: l.hasDropCap,
      startsParagraph: l.startsParagraph,
      fontSize: l.fontSize,
      baselineY: l.baselineY,
      box: l.box,
      charCount: l.text.length,
    })),
  };

  const blob = new Blob([JSON.stringify(anonymized, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linefocus-debug-p${layout.pageNumber}-anonymized.json`;
  a.click();
  URL.revokeObjectURL(url);
}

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
        <span>
          P{layout.pageNumber} · {layout.columnCount}col · {layout.lines.length} lines (
          {layout.navigableLineIndices.length} nav) · body {layout.bodyFontSize}pt
          · {layout.reliability.reason}
        </span>
        <button
          type="button"
          className="debug-export-btn"
          onClick={(e) => {
            e.stopPropagation();
            exportAnonymizedGeometry(layout);
          }}
          title="Export anonymized line geometry JSON (no document text) for bug reports"
        >
          Export JSON
        </button>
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
            <span className="debug-line-tag" style={{ backgroundColor: color }}>
              #{line.index} {line.column !== 'full' ? `${line.column[0]}:` : ''}
              {line.role}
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
