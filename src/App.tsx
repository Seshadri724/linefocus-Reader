import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { detectPageLines } from './layout/index.ts';
import { computeDocumentFingerprint } from './pdf/fingerprint.ts';
import { extractPageGeometry, loadLocalPdf } from './pdf/pdfLoader.ts';
import { ManualRuler } from './reader/ManualRuler.tsx';
import { ReaderView } from './reader/ReaderView.tsx';
import { useAutoHideChrome } from './reader/useAutoHideChrome.ts';
import { useKeyboardShortcuts } from './reader/useKeyboardShortcuts.ts';
import { readerPersistence } from './storage/settingsStore.ts';
import type { PageLayout } from './types/layout.ts';
import {
  DEFAULT_GLOBAL_SETTINGS,
  type ClearLinesCount,
  type GlobalSettings,
  type ReaderError,
  type ThemeMode,
} from './types/reader.ts';
import { EmptyState } from './ui/EmptyState.tsx';
import { ErrorBanner } from './ui/ErrorBanner.tsx';
import { LiveRegion } from './ui/LiveRegion.tsx';
import { Toolbar } from './ui/Toolbar.tsx';

function getNavigableIndices(layout: PageLayout, skipMarginalia: boolean): number[] {
  if (!skipMarginalia) {
    return layout.lines.map((l) => l.index);
  }
  return layout.navigableLineIndices.length > 0
    ? layout.navigableLineIndices
    : layout.lines.map((l) => l.index);
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ReaderError | null>(null);

  const [layouts, setLayouts] = useState<Map<number, PageLayout>>(new Map());
  const layoutsRef = useRef<Map<number, PageLayout>>(new Map());
  const inFlightPages = useRef<Set<number>>(new Set());

  const [activePage, setActivePage] = useState(1);
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [zoom, setZoom] = useState(1.25);
  const [focusEnabled, setFocusEnabled] = useState(true);
  const [manualRulerEnabled, setManualRulerEnabled] = useState(false);
  const [manualRulerY, setManualRulerY] = useState(0.42);
  const [manualRulerHeight, setManualRulerHeight] = useState(44);
  const [shiftRevealed, setShiftRevealed] = useState(false);
  const [debugEnabled, setDebugEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === '1';
  });

  const [dismissedAdvisoryPage, setDismissedAdvisoryPage] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const { chromeVisible, showChrome, hideChromeForReading } = useAutoHideChrome(
    pdfDoc !== null,
  );

  // Load persisted global settings on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      const loaded = await readerPersistence.loadGlobalSettings();
      if (!active) return;
      setSettings(loaded);
      setStorageWarning(readerPersistence.storageWarning);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Apply theme token to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const ensurePageLayout = useCallback(
    async (doc: PDFDocumentProxy, pageNum: number): Promise<PageLayout | null> => {
      if (pageNum < 1 || pageNum > doc.numPages) return null;
      const cached = layoutsRef.current.get(pageNum);
      if (cached) return cached;
      if (inFlightPages.current.has(pageNum)) return null;

      inFlightPages.current.add(pageNum);
      try {
        const page = await doc.getPage(pageNum);
        const geometry = await extractPageGeometry(page, pageNum);
        const layout = detectPageLines(geometry);
        layoutsRef.current.set(pageNum, layout);
        setLayouts(new Map(layoutsRef.current));
        return layout;
      } finally {
        inFlightPages.current.delete(pageNum);
      }
    },
    [],
  );

  // Pre-extract nearby pages around activePage for instant page turns
  useEffect(() => {
    if (!pdfDoc) return;
    const pagesToWarm = [
      activePage,
      activePage + 1,
      activePage - 1,
      activePage + 2,
    ].filter((p) => p >= 1 && p <= pdfDoc.numPages);

    for (const p of pagesToWarm) {
      void ensurePageLayout(pdfDoc, p);
    }
  }, [pdfDoc, activePage, ensurePageLayout]);

  // Persist per-document reading state (debounced)
  useEffect(() => {
    if (!fingerprint || !fileName) return;
    const timer = window.setTimeout(() => {
      void readerPersistence.saveDocumentState({
        fingerprint,
        fileName,
        pageNumber: activePage,
        lineIndex: activeLineIndex,
        zoom,
        focusEnabled,
        manualRulerEnabled,
        manualRulerY,
        manualRulerHeight,
        updatedAt: Date.now(),
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    fingerprint,
    fileName,
    activePage,
    activeLineIndex,
    zoom,
    focusEnabled,
    manualRulerEnabled,
    manualRulerY,
    manualRulerHeight,
  ]);

  const handleOpenFile = useCallback(
    async (file: File) => {
      setError(null);
      setLoading(true);
      setDismissedAdvisoryPage(null);

      try {
        const prevDoc = pdfDoc;
        const loaded = await loadLocalPdf(file);
        const fp = await computeDocumentFingerprint(loaded.doc, loaded.bytes);
        const saved = await readerPersistence.loadDocumentState(fp);

        if (prevDoc) {
          void prevDoc.destroy();
        }

        layoutsRef.current = new Map();
        setLayouts(new Map());

        const startPage = Math.min(
          loaded.pageCount,
          Math.max(1, saved?.pageNumber ?? 1),
        );
        const initialLayout = await ensurePageLayout(loaded.doc, startPage);

        let startLine = saved?.lineIndex ?? 0;
        if (initialLayout) {
          const nav = getNavigableIndices(initialLayout, settings.skipMarginalia);
          if (saved?.lineIndex !== undefined && initialLayout.lines[saved.lineIndex]) {
            startLine = saved.lineIndex;
          } else {
            startLine = nav[0] ?? 0;
          }
        }

        setPdfDoc(loaded.doc);
        setFingerprint(fp);
        setFileName(file.name);
        setPageCount(loaded.pageCount);
        setActivePage(startPage);
        setActiveLineIndex(startLine);
        setZoom(saved?.zoom ?? 1.25);
        setFocusEnabled(saved?.focusEnabled ?? true);
        setManualRulerEnabled(saved?.manualRulerEnabled ?? false);
        setManualRulerY(saved?.manualRulerY ?? 0.42);
        setManualRulerHeight(saved?.manualRulerHeight ?? 44);
        setAnnouncement(
          `Opened ${file.name}, ${loaded.pageCount} pages. On page ${startPage}.`,
        );
      } catch (err) {
        const readerErr = err as ReaderError;
        setError(
          readerErr && typeof readerErr.code === 'string'
            ? readerErr
            : {
                code: 'load-failed',
                title: 'Could not open PDF',
                message: 'An unexpected error occurred while reading the file.',
                canOfferManualRuler: false,
              },
        );
      } finally {
        setLoading(false);
      }
    },
    [pdfDoc, ensurePageLayout, settings.skipMarginalia],
  );

  // Step forward or backward across lines, crossing pages and skipping blank pages
  const stepLine = useCallback(
    async (direction: 1 | -1) => {
      if (!pdfDoc) return;
      hideChromeForReading();

      const currentLayout =
        layoutsRef.current.get(activePage) ??
        (await ensurePageLayout(pdfDoc, activePage));

      if (currentLayout) {
        const nav = getNavigableIndices(currentLayout, settings.skipMarginalia);
        const pos = nav.indexOf(activeLineIndex);
        if (pos !== -1) {
          const nextPos = pos + direction;
          if (nextPos >= 0 && nextPos < nav.length) {
            setActiveLineIndex(nav[nextPos]!);
            return;
          }
        } else if (nav.length > 0) {
          // Recover cleanly if current line was a clicked header/footer
          const target =
            direction > 0
              ? nav.find((idx) => idx > activeLineIndex)
              : [...nav].reverse().find((idx) => idx < activeLineIndex);
          if (target !== undefined) {
            setActiveLineIndex(target);
            return;
          }
        }
      }

      // Cross page boundary, skipping blank pages
      let candidatePage = activePage + direction;
      let skippedBlank = 0;

      while (candidatePage >= 1 && candidatePage <= pdfDoc.numPages) {
        const nextLayout =
          layoutsRef.current.get(candidatePage) ??
          (await ensurePageLayout(pdfDoc, candidatePage));

        if (!nextLayout) break;

        if (nextLayout.reliability.reason === 'blank' && nextLayout.lines.length === 0) {
          skippedBlank += 1;
          candidatePage += direction;
          continue;
        }

        const nav = getNavigableIndices(nextLayout, settings.skipMarginalia);
        const targetLine =
          direction > 0 ? (nav[0] ?? 0) : (nav[nav.length - 1] ?? 0);

        setActivePage(candidatePage);
        setActiveLineIndex(targetLine);
        setDismissedAdvisoryPage(null);
        setAnnouncement(
          skippedBlank > 0
            ? `Page ${candidatePage} of ${pdfDoc.numPages} (skipped ${skippedBlank} blank ${skippedBlank === 1 ? 'page' : 'pages'}).`
            : `Page ${candidatePage} of ${pdfDoc.numPages}.`,
        );
        return;
      }
    },
    [pdfDoc, activePage, activeLineIndex, ensurePageLayout, settings.skipMarginalia, hideChromeForReading],
  );

  const handleJumpToLine = useCallback((pageNum: number, lineIdx: number) => {
    setActivePage(pageNum);
    setActiveLineIndex(lineIdx);
    setDismissedAdvisoryPage(null);
  }, []);

  const updateSettings = useCallback((patch: Partial<GlobalSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void readerPersistence.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const handleDeleteAllData = useCallback(async () => {
    await readerPersistence.deleteAllData();
    setSettings(DEFAULT_GLOBAL_SETTINGS);
    setAnnouncement('All locally stored reading data and settings have been deleted.');
  }, []);

  const shortcutHandlers = useMemo(
    () => ({
      enabled: pdfDoc !== null,
      manualRulerEnabled,
      onNextLine: () => void stepLine(1),
      onPrevLine: () => void stepLine(-1),
      onToggleFocus: () => {
        setFocusEnabled((prev) => {
          const next = !prev;
          setAnnouncement(next ? 'Line focus enabled.' : 'Line focus disabled.');
          return next;
        });
      },
      onSetClearLines: (count: ClearLinesCount) => {
        updateSettings({ clearLines: count });
        setAnnouncement(`Showing ${count} clear ${count === 1 ? 'line' : 'lines'}.`);
      },
      onShiftRevealChange: setShiftRevealed,
      onNudgeRuler: (deltaPx: number) => {
        hideChromeForReading();
        const vh = Math.max(1, window.innerHeight);
        setManualRulerY((prev) =>
          Math.min(0.92, Math.max(0.08, prev + deltaPx / vh)),
        );
      },
      onResizeRuler: (deltaPx: number) => {
        setManualRulerHeight((prev) => Math.min(240, Math.max(20, prev + deltaPx)));
      },
      onShowChrome: showChrome,
    }),
    [pdfDoc, manualRulerEnabled, stepLine, updateSettings, hideChromeForReading, showChrome],
  );

  useKeyboardShortcuts(shortcutHandlers);

  const activeLayout = layouts.get(activePage) ?? null;
  const advisoryMessage =
    activeLayout &&
    !activeLayout.reliability.reliable &&
    !manualRulerEnabled &&
    dismissedAdvisoryPage !== activePage
      ? activeLayout.reliability.message
      : null;

  return (
    <div
      className="app-shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) void handleOpenFile(file);
      }}
    >
      <Toolbar
        visible={chromeVisible}
        fileName={fileName}
        activePage={activePage}
        pageCount={pageCount}
        zoom={zoom}
        focusEnabled={focusEnabled}
        manualRulerEnabled={manualRulerEnabled}
        debugEnabled={debugEnabled}
        settings={settings}
        onFocusInside={showChrome}
        onOpenFile={(file) => void handleOpenFile(file)}
        onToggleFocus={() => {
          setManualRulerEnabled(false);
          setFocusEnabled((prev) => !prev);
        }}
        onToggleManualRuler={() => {
          setManualRulerEnabled((prev) => {
            const next = !prev;
            setAnnouncement(
              next ? 'Manual ruler enabled.' : 'Manual ruler disabled.',
            );
            return next;
          });
        }}
        onToggleDebug={() => setDebugEnabled((prev) => !prev)}
        onChangeZoom={setZoom}
        onChangeTheme={(theme: ThemeMode) => updateSettings({ theme })}
        onChangeDimming={(dimmingStrength) => updateSettings({ dimmingStrength })}
        onChangeClearLines={(clearLines) => updateSettings({ clearLines })}
        onDeleteAllData={() => void handleDeleteAllData()}
      />

      <ErrorBanner
        error={error}
        advisoryMessage={advisoryMessage}
        storageWarning={storageWarning}
        showManualRulerAction={Boolean(activeLayout?.reliability.suggestManualRuler)}
        onEnableManualRuler={() => setManualRulerEnabled(true)}
        onDismissError={() => setError(null)}
        onDismissAdvisory={() => setDismissedAdvisoryPage(activePage)}
      />

      {loading && (
        <div className="loading-state" role="status" aria-live="polite">
          Opening PDF locally…
        </div>
      )}

      {!loading && !pdfDoc && <EmptyState onOpenFile={(file) => void handleOpenFile(file)} />}

      {!loading && pdfDoc && (
        <ReaderView
          doc={pdfDoc}
          pageCount={pageCount}
          layouts={layouts}
          activePage={activePage}
          activeLineIndex={activeLineIndex}
          zoom={zoom}
          focusEnabled={focusEnabled}
          manualRulerEnabled={manualRulerEnabled}
          clearLines={settings.clearLines}
          dimmingStrength={settings.dimmingStrength}
          shiftRevealed={shiftRevealed}
          debugEnabled={debugEnabled}
          themePageCanvas={settings.themePageCanvas}
          onJumpToLine={handleJumpToLine}
        />
      )}

      <ManualRuler
        enabled={pdfDoc !== null && manualRulerEnabled}
        yRatio={manualRulerY}
        heightPx={manualRulerHeight}
        dimmingStrength={settings.dimmingStrength}
        revealed={shiftRevealed}
        onChangeYRatio={setManualRulerY}
        onChangeHeightPx={setManualRulerHeight}
      />

      <LiveRegion announcement={announcement} />
    </div>
  );
};
