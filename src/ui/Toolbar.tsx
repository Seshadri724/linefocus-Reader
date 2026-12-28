import React, { useEffect, useRef, useState } from 'react';
import type { ClearLinesCount, DarkCanvasMode, FocusStyle, GlobalSettings, RulerTint, ThemeMode } from '../types/reader.ts';

export interface ToolbarProps {
  visible: boolean;
  fileName: string | null;
  activePage: number;
  pageCount: number;
  zoom: number;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  debugEnabled: boolean;
  outlineOpen: boolean;
  hasOutline: boolean;
  settings: GlobalSettings;
  searchQuery: string;
  searchMatchIndex: number;
  searchMatchCount: number;
  searchProgress: string | null;
  onFitWidth: () => void;
  onFitPage: () => void;
  onCropMargins: () => void;
  bookmarkCount: number;
  onBookmarkLine: () => void;
  onExportBookmarks: () => void;
  pacerActive: boolean;
  readAloudActive: boolean;
  onTogglePacer: () => void;
  onToggleReadAloud: () => void;
  onOpenPalette: () => void;
  onFocusInside: () => void;
  onOpenFile: (file: File) => void;
  onCloseDocument: () => void;
  onToggleOutline: () => void;
  onJumpToPage: (pageNumber: number) => void;
  onSearchQueryChange: (query: string) => void;
  onSearchStep: (direction: 1 | -1) => void;
  onToggleFocus: () => void;
  onToggleManualRuler: () => void;
  onToggleDebug: () => void;
  onChangeZoom: (zoom: number) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeDimming: (strength: number) => void;
  onChangeClearLines: (count: ClearLinesCount) => void;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => void;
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
  outlineOpen,
  hasOutline,
  settings,
  searchQuery,
  searchMatchIndex,
  searchMatchCount,
  searchProgress,
  onFitWidth,
  onFitPage,
  onCropMargins,
  bookmarkCount,
  onBookmarkLine,
  onExportBookmarks,
  pacerActive,
  readAloudActive,
  onTogglePacer,
  onToggleReadAloud,
  onOpenPalette,
  onFocusInside,
  onOpenFile,
  onCloseDocument,
  onToggleOutline,
  onJumpToPage,
  onSearchQueryChange,
  onSearchStep,
  onToggleFocus,
  onToggleManualRuler,
  onToggleDebug,
  onChangeZoom,
  onChangeTheme,
  onChangeDimming,
  onChangeClearLines,
  onUpdateSettings,
  onDeleteAllData,
}) => {
  const headerRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pageDraft, setPageDraft] = useState(String(activePage));
  const [optionsOpen, setOptionsOpen] = useState(false);

  useEffect(() => {
    setPageDraft(String(activePage));
  }, [activePage]);

  // Keep --toolbar-offset in sync with the actual wrapped height of the toolbar
  // so advisory/error banners and drawers never sit underneath a multi-row header.
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === 'undefined') return;
    const sync = () => {
      const h = visible ? Math.ceil(el.getBoundingClientRect().height) : 0;
      document.documentElement.style.setProperty('--toolbar-offset', `${h}px`);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, fileName, searchQuery]);

  const commitPageJump = () => {
    const parsed = Number.parseInt(pageDraft, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= pageCount) {
      onJumpToPage(parsed);
    } else {
      setPageDraft(String(activePage));
    }
  };

  return (
    <header
      ref={headerRef}
      className={`reader-toolbar ${visible ? 'is-visible' : 'is-hidden'}`}
      role="banner"
      aria-label="Reader controls"
      onFocus={onFocusInside}
    >
      <div className="toolbar-group">
        <button
          type="button"
          className="toolbar-btn toolbar-btn-primary toolbar-open-btn"
          onClick={() => inputRef.current?.click()}
        >
          Open PDF
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          data-testid="toolbar-file-input"
          aria-label="Choose a local PDF file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onOpenFile(f);
            e.target.value = '';
          }}
        />
        {fileName && (
          <>
            <button
              type="button"
              className="toolbar-btn toolbar-desktop-only"
              data-testid="close-doc-btn"
              onClick={onCloseDocument}
              title="Close current PDF"
            >
              Close
            </button>
            <button
              type="button"
              className={`toolbar-btn ${outlineOpen ? 'is-active' : ''}`}
              aria-pressed={outlineOpen}
              data-testid="outline-btn"
              onClick={() => {
                setOptionsOpen(false);
                onToggleOutline();
              }}
              title={hasOutline ? 'Table of contents' : 'Table of contents (no bookmarks)'}
            >
              Contents
            </button>
            <span className="toolbar-doc-meta" title={fileName}>
              <span className="toolbar-doc-name">{fileName}</span>
              <span className="toolbar-page-jump">
                <label className="sr-only" htmlFor="page-jump-input">
                  Jump to page
                </label>
                <input
                  id="page-jump-input"
                  data-testid="page-jump-input"
                  type="number"
                  min={1}
                  max={Math.max(1, pageCount)}
                  value={pageDraft}
                  onChange={(e) => setPageDraft(e.target.value)}
                  onBlur={commitPageJump}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitPageJump();
                    }
                  }}
                  className="toolbar-page-input"
                />
                <span className="toolbar-page-counter" data-testid="page-counter">
                  Page {activePage} / {pageCount}
                </span>
              </span>
            </span>
          </>
        )}
      </div>

      {fileName && (
        <div className="toolbar-group toolbar-group-search toolbar-desktop-only" role="search" aria-label="Search document">
          <label className="sr-only" htmlFor="doc-search-input">
            Find text in document
          </label>
          <input
            id="doc-search-input"
            data-testid="doc-search-input"
            type="search"
            placeholder="Find text…"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onSearchStep(e.shiftKey ? -1 : 1);
              }
            }}
            className="toolbar-search-input"
          />
          {searchQuery.trim().length > 0 && (
            <>
              <span className="toolbar-page-counter" data-testid="search-count">
                {searchProgress ?? (searchMatchCount > 0
                  ? `${searchMatchIndex + 1} / ${searchMatchCount}`
                  : '0 / 0')}
              </span>
              <button
                type="button"
                className="toolbar-btn"
                aria-label="Previous search match"
                onClick={() => onSearchStep(-1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="toolbar-btn"
                aria-label="Next search match"
                onClick={() => onSearchStep(1)}
              >
                ↓
              </button>
            </>
          )}
        </div>
      )}

      <div className="toolbar-group toolbar-desktop-only" role="group" aria-label="Focus mode controls">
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
          title="Manual ruler for scanned, table, or RTL pages"
        >
          Ruler
        </button>
      </div>

      <div className="toolbar-group toolbar-group-display" role="group" aria-label="Display settings">
        <label className="toolbar-slider-label toolbar-desktop-only">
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

        <div className="toolbar-zoom toolbar-desktop-only" role="group" aria-label="Zoom controls">
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Zoom out"
            onClick={() =>
              onChangeZoom(Math.max(0.4, Math.round((zoom - 0.15) * 100) / 100))
            }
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
            onClick={() =>
              onChangeZoom(Math.min(2.5, Math.round((zoom + 0.15) * 100) / 100))
            }
          >
            +
          </button>
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Fit page width"
            onClick={onFitWidth}
          >
            Fit W
          </button>
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Fit whole page"
            onClick={onFitPage}
          >
            Fit P
          </button>
          <button
            type="button"
            className="toolbar-btn"
            aria-label="Auto-crop blank page margins"
            title="Smart auto-crop blank margins"
            onClick={onCropMargins}
          >
            Crop
          </button>
        </div>

        <label className="toolbar-select-label toolbar-desktop-only">
          <span className="sr-only">Color theme</span>
          <select
            aria-label="Color theme"
            value={settings.theme}
            onChange={(e) => onChangeTheme(e.target.value as ThemeMode)}
          >
            <option value="light">Light</option>
            <option value="sepia">Sepia</option>
            <option value="dark">Dark</option>
            <option value="high-contrast">High Contrast</option>
          </select>
        </label>

        <div className="toolbar-popover-wrap">
          <button
            type="button"
            className={`toolbar-btn ${optionsOpen ? 'is-active' : ''}`}
            aria-expanded={optionsOpen}
            aria-controls="reader-options-popover"
            onClick={() => setOptionsOpen((prev) => !prev)}
          >
            Options
          </button>
          {optionsOpen && (
            <div
              id="reader-options-popover"
              className="toolbar-options-popover"
              role="dialog"
              aria-label="Reading options"
            >
              <div className="mobile-sheet-header">
                <strong>Controls &amp; Options</strong>
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => setOptionsOpen(false)}
                  aria-label="Close options"
                >
                  Done
                </button>
              </div>
              <div className="mobile-sheet-controls">
                {fileName && (
                  <div className="mobile-control-row" role="search" aria-label="Search document">
                    <input
                      type="search"
                      placeholder="Find text…"
                      value={searchQuery}
                      onChange={(e) => onSearchQueryChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onSearchStep(e.shiftKey ? -1 : 1);
                        }
                      }}
                      className="toolbar-search-input mobile-search-input"
                    />
                    {searchQuery.trim().length > 0 && (
                      <>
                        <span className="toolbar-page-counter">
                          {searchProgress ??
                            (searchMatchCount > 0
                              ? `${searchMatchIndex + 1}/${searchMatchCount}`
                              : '0/0')}
                        </span>
                        <button type="button" className="toolbar-btn" aria-label="Previous match" onClick={() => onSearchStep(-1)}>↑</button>
                        <button type="button" className="toolbar-btn" aria-label="Next match" onClick={() => onSearchStep(1)}>↓</button>
                      </>
                    )}
                  </div>
                )}
                <div className="mobile-control-row">
                  <button
                    type="button"
                    className={`toolbar-btn ${focusEnabled && !manualRulerEnabled ? 'is-active' : ''}`}
                    aria-pressed={focusEnabled && !manualRulerEnabled}
                    onClick={onToggleFocus}
                  >
                    Focus
                  </button>
                  <div className="toolbar-segmented" role="group" aria-label="Clear lines">
                    {([1, 3, 5] as const).map((count) => (
                      <button
                        key={count}
                        type="button"
                        className={`toolbar-seg-btn ${settings.clearLines === count ? 'is-active' : ''}`}
                        aria-pressed={settings.clearLines === count}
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
                  >
                    Ruler
                  </button>
                </div>
                <div className="mobile-control-row">
                  <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => onChangeZoom(Math.max(0.4, Math.round((zoom - 0.15) * 100) / 100))}
                  >
                    −
                  </button>
                  <span className="toolbar-zoom-val">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => onChangeZoom(Math.min(2.5, Math.round((zoom + 0.15) * 100) / 100))}
                  >
                    +
                  </button>
                  <button type="button" className="toolbar-btn" onClick={onFitWidth}>Fit W</button>
                  <button type="button" className="toolbar-btn" onClick={onCropMargins}>Crop</button>
                </div>
                <label className="option-toggle">
                  <span>Dim ({Math.round(settings.dimmingStrength * 100)}%)</span>
                  <input
                    type="range"
                    min={0.25}
                    max={0.9}
                    step={0.05}
                    value={settings.dimmingStrength}
                    onChange={(e) => onChangeDimming(parseFloat(e.target.value))}
                  />
                </label>
                <div className="mobile-control-row">
                  <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => {
                      setOptionsOpen(false);
                      onCloseDocument();
                    }}
                  >
                    Close PDF
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => {
                      setOptionsOpen(false);
                      inputRef.current?.click();
                    }}
                  >
                    Open another PDF
                  </button>
                </div>
                <label className="option-toggle">
                  <span>Theme</span>
                  <select
                    value={settings.theme}
                    onChange={(e) => onChangeTheme(e.target.value as ThemeMode)}
                  >
                    <option value="light">Light</option>
                    <option value="sepia">Sepia</option>
                    <option value="dark">Dark</option>
                    <option value="high-contrast">High Contrast</option>
                  </select>
                </label>
              </div>
              <label className="option-toggle">
                <span>Focus style</span>
                <select
                  aria-label="Focus style"
                  value={settings.focusStyle}
                  onChange={(e) =>
                    onUpdateSettings({ focusStyle: e.target.value as FocusStyle })
                  }
                >
                  <option value="dim">Dim surrounding</option>
                  <option value="curtain">Dim past lines only</option>
                  <option value="highlight">Soft highlight</option>
                  <option value="underline">Underline bar</option>
                </select>
              </label>
              <label className="option-toggle">
                <span>Ruler tint</span>
                <select
                  aria-label="Ruler tint"
                  value={settings.rulerTint}
                  onChange={(e) =>
                    onUpdateSettings({ rulerTint: e.target.value as RulerTint })
                  }
                >
                  <option value="none">None</option>
                  <option value="amber">Warm Amber</option>
                  <option value="sage">Calm Sage</option>
                  <option value="blue">Soft Blue</option>
                </select>
              </label>
              <button
                type="button"
                className="toolbar-btn"
                onClick={onBookmarkLine}
                title="Bookmark current line (B)"
              >
                Bookmark line (B) ({bookmarkCount})
              </button>
              {bookmarkCount > 0 && (
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={onExportBookmarks}
                >
                  Export bookmarks (.md)
                </button>
              )}
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.parafovealLookahead}
                  onChange={(e) =>
                    onUpdateSettings({ parafovealLookahead: e.target.checked })
                  }
                />
                <span>Parafoveal look-ahead (next line softer)</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.coolingTrail}
                  onChange={(e) =>
                    onUpdateSettings({ coolingTrail: e.target.checked })
                  }
                />
                <span>Cooling ink fade trail</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.driftGuard}
                  onChange={(e) =>
                    onUpdateSettings({ driftGuard: e.target.checked })
                  }
                />
                <span>Passive drift guard (idle pulse)</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.maskNextLine}
                  onChange={(e) =>
                    onUpdateSettings({ maskNextLine: e.target.checked })
                  }
                />
                <span>Active-recall: mask next line (M)</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.tactileAudio}
                  onChange={(e) =>
                    onUpdateSettings({ tactileAudio: e.target.checked })
                  }
                />
                <span>Tactile paper micro-tick audio</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.keepBlocksTogether}
                  onChange={(e) =>
                    onUpdateSettings({ keepBlocksTogether: e.target.checked })
                  }
                />
                <span>Keep code / equations / captions together</span>
              </label>
              <label className="option-toggle">
                <span>Pacer ({settings.pacerWpm} WPM)</span>
                <input
                  type="range"
                  min={120}
                  max={600}
                  step={20}
                  value={settings.pacerWpm}
                  aria-label="Auto-pacer words per minute"
                  onChange={(e) =>
                    onUpdateSettings({ pacerWpm: Number(e.target.value) })
                  }
                />
              </label>
              <button
                type="button"
                className={`toolbar-btn ${pacerActive ? 'is-active' : ''}`}
                onClick={onTogglePacer}
              >
                {pacerActive ? 'Pause Pacer (P)' : 'Start WPM Pacer (P)'}
              </button>
              <button
                type="button"
                className={`toolbar-btn ${readAloudActive ? 'is-active' : ''}`}
                onClick={onToggleReadAloud}
              >
                {readAloudActive ? 'Stop Read-Along' : 'Start Local Read-Along'}
              </button>
              <button
                type="button"
                className="toolbar-btn"
                onClick={onOpenPalette}
              >
                Command Palette (Ctrl+K)
              </button>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.themePageCanvas}
                  onChange={(e) =>
                    onUpdateSettings({ themePageCanvas: e.target.checked })
                  }
                />
                <span>Tint / adapt page in Dark &amp; Sepia</span>
              </label>
              <label className="option-toggle">
                <span>Dark page style</span>
                <select
                  aria-label="Dark mode page style"
                  value={settings.darkCanvasMode}
                  onChange={(e) =>
                    onUpdateSettings({ darkCanvasMode: e.target.value as DarkCanvasMode })
                  }
                >
                  <option value="warm-paper">Warm dim (keeps photos intact)</option>
                  <option value="invert">Full invert (highest contrast)</option>
                  <option value="none">Pure white paper</option>
                </select>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.skipMarginalia}
                  onChange={(e) =>
                    onUpdateSettings({ skipMarginalia: e.target.checked })
                  }
                />
                <span>Skip running headers &amp; page numbers</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.wheelStepsLine}
                  onChange={(e) =>
                    onUpdateSettings({ wheelStepsLine: e.target.checked })
                  }
                />
                <span>Scroll wheel steps lines</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={settings.followCursor}
                  onChange={(e) =>
                    onUpdateSettings({ followCursor: e.target.checked })
                  }
                />
                <span>Focus follows cursor</span>
              </label>
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={debugEnabled}
                  onChange={onToggleDebug}
                />
                <span>Show Debug line boxes</span>
              </label>
              <button
                type="button"
                className="toolbar-btn toolbar-btn-subtle"
                onClick={onDeleteAllData}
              >
                Clear all local data
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
