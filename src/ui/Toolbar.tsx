import React, { useRef } from 'react';
import type { ClearLinesCount, GlobalSettings, ThemeMode } from '../types/reader.ts';

export interface ToolbarProps {
  visible: boolean;
  fileName: string | null;
  activePage: number;
  pageCount: number;
  zoom: number;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  debugEnabled: boolean;
  settings: GlobalSettings;
  onFocusInside: () => void;
  onOpenFile: (file: File) => void;
  onToggleFocus: () => void;
  onToggleManualRuler: () => void;
  onToggleDebug: () => void;
  onChangeZoom: (zoom: number) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeDimming: (strength: number) => void;
  onChangeClearLines: (count: ClearLinesCount) => void;
  onDeleteAllData: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  visible,
  fileName,
  activePage,
  pageCount,
  zoom,
  focusEnabled,
  manualRulerEnabled,
  debugEnabled,
  settings,
  onFocusInside,
  onOpenFile,
  onToggleFocus,
  onToggleManualRuler,
  onToggleDebug,
  onChangeZoom,
  onChangeTheme,
  onChangeDimming,
  onChangeClearLines,
  onDeleteAllData,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header
      className={`reader-toolbar ${visible ? 'is-visible' : 'is-hidden'}`}
      role="banner"
      aria-label="Reader controls"
      onFocus={onFocusInside}
    >
      <div className="toolbar-group">
        <button
          type="button"
          className="toolbar-btn toolbar-btn-primary"
          onClick={() => inputRef.current?.click()}
        >
          Open PDF
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          aria-label="Choose a local PDF file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onOpenFile(f);
            e.target.value = '';
          }}
        />
        {fileName && (
          <span className="toolbar-doc-meta" title={fileName}>
            <span className="toolbar-doc-name">{fileName}</span>
            <span className="toolbar-page-counter" data-testid="page-counter">
              Page {activePage} / {pageCount}
            </span>
          </span>
        )}
      </div>

      <div className="toolbar-group" role="group" aria-label="Focus mode controls">
        <button
          type="button"
          className={`toolbar-btn ${focusEnabled && !manualRulerEnabled ? 'is-active' : ''}`}
          aria-pressed={focusEnabled && !manualRulerEnabled}
          onClick={onToggleFocus}
          title="Toggle line focus (F)"
        >
          Focus (F)
        </button>

        <div className="toolbar-segmented" role="group" aria-label="Clear lines count">
          {([1, 3, 5] as const).map((count) => (
            <button
              key={count}
              type="button"
              className={`toolbar-seg-btn ${settings.clearLines === count ? 'is-active' : ''}`}
              aria-pressed={settings.clearLines === count}
              aria-label={`${count} clear ${count === 1 ? 'line' : 'lines'}`}
              onClick={() => onChangeClearLines(count)}
            >
              {count}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`toolbar-btn ${manualRulerEnabled ? 'is-active' : ''}`}
          aria-pressed={manualRulerEnabled}
          onClick={onToggleManualRuler}
          title="Manual ruler for scanned, table, or two-column pages"
        >
          Ruler
        </button>
      </div>

      <div className="toolbar-group" role="group" aria-label="Display settings">
        <label className="toolbar-slider-label">
          <span>Dim</span>
          <input
            type="range"
            min={0.25}
            max={0.9}
            step={0.05}
            value={settings.dimmingStrength}
            aria-label="Dimming strength"
            onChange={(e) => onChangeDimming(parseFloat(e.target.value))}
          />
        </label>

        <div className="toolbar-zoom" role="group" aria-label="Zoom controls">
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Zoom out"
            onClick={() => onChangeZoom(Math.max(0.6, Math.round((zoom - 0.15) * 100) / 100))}
          >
            −
          </button>
          <span className="toolbar-zoom-val" data-testid="zoom-value">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Zoom in"
            onClick={() => onChangeZoom(Math.min(2.5, Math.round((zoom + 0.15) * 100) / 100))}
          >
            +
          </button>
        </div>

        <label className="toolbar-select-label">
          <span className="sr-only">Color theme</span>
          <select
            aria-label="Color theme"
            value={settings.theme}
            onChange={(e) => onChangeTheme(e.target.value as ThemeMode)}
          >
            <option value="light">Light</option>
            <option value="sepia">Sepia</option>
            <option value="dark">Dark</option>
          </select>
        </label>

        <button
          type="button"
          className={`toolbar-btn ${debugEnabled ? 'is-active' : ''}`}
          aria-pressed={debugEnabled}
          onClick={onToggleDebug}
          title="Show detected line bounding boxes"
        >
          Debug
        </button>

        <button
          type="button"
          className="toolbar-btn toolbar-btn-subtle"
          onClick={onDeleteAllData}
          title="Delete all locally stored reading positions and settings"
        >
          Clear data
        </button>
      </div>
    </header>
  );
};
