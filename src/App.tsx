import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  createInitialSessionState,
  sessionReducer,
} from './features/session/sessionReducer.ts';
import {
  layoutWorkerClient,
  type JobPriority,
} from './features/worker/layoutWorkerClient.ts';
import { findCrossLineMatches, type CrossLineMatch } from './layout/index.ts';
import { computeDocumentFingerprint } from './pdf/fingerprint.ts';
import {
  destroyLoadedPdf,
  extractDocumentOutline,
  extractPageGeometry,
  loadLocalPdf,
} from './pdf/pdfLoader.ts';
import { ManualRuler } from './reader/ManualRuler.tsx';
import { ReaderView } from './reader/ReaderView.tsx';
import { useAutoHideChrome } from './reader/useAutoHideChrome.ts';
import { useKeyboardShortcuts } from './reader/useKeyboardShortcuts.ts';
import { useReadingRhythm } from './reader/useReadingRhythm.ts';
import { useTactileAudio } from './reader/useTactileAudio.ts';
import { readerPersistence } from './storage/settingsStore.ts';
import {
  clearAllRecentBooks,
  listRecentBooks,
  loadRecentBookFile,
  saveRecentBook,
} from './storage/recentBooks.ts';
import type { OutlineNode, PageLayout } from './types/layout.ts';
import {
  DEFAULT_GLOBAL_SETTINGS,
  type ClearLinesCount,
  type GlobalSettings,
  type LineBookmark,
  type ReaderError,
  type RecentBookMeta,
  type ReturnAnchor,
  type ThemeMode,
} from './types/reader.ts';
import { AmbientEdgeRibbon } from './ui/AmbientEdgeRibbon.tsx';
import { AnchorReturnTab } from './ui/AnchorReturnTab.tsx';
import { EmptyState } from './ui/EmptyState.tsx';
import { ErrorBanner } from './ui/ErrorBanner.tsx';
import { LiveRegion } from './ui/LiveRegion.tsx';
import { OnboardingHint } from './ui/OnboardingHint.tsx';
import { CommandPalette } from './ui/CommandPalette.tsx';
import { OutlineDrawer } from './ui/OutlineDrawer.tsx';
import { Toolbar } from './ui/Toolbar.tsx';

interface LaunchQueueLike {
  setConsumer: (
    consumer: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void,
  ) => void;
}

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
  const [recentBooks, setRecentBooks] = useState<RecentBookMeta[]>(() => listRecentBooks());
  const rawPageTextCacheRef = useRef<Map<number, string>>(new Map());

  const [session, dispatch] = useReducer(
    sessionReducer,
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1',
    createInitialSessionState,
  );

  const [layouts, setLayouts] = useState<Map<number, PageLayout>>(new Map());
  const layoutsRef = useRef<Map<number, PageLayout>>(new Map());
  const inFlightPages = useRef<Map<number, Promise<PageLayout | null>>>(new Map());
  const activeDocRef = useRef<PDFDocumentProxy | null>(null);

  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [outlineOpen, setOutlineOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<CrossLineMatch[]>([]);
  const [bookmarks, setBookmarks] = useState<LineBookmark[]>([]);
  const [returnAnchor, setReturnAnchor] = useState<ReturnAnchor | null>(null);
  const [pacerActive, setPacerActive] = useState(false);
  const [readAloudActive, setReadAloudActive] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchMatchIndex, setSearchMatchIndex] = useState(0);
  const [searchProgress, setSearchProgress] = useState<string | null>(null);
  const searchGenerationRef = useRef(0);
  const { playTick } = useTactileAudio(settings.tactileAudio);

  const { chromeVisible, showChrome, hideChromeForReading } = useAutoHideChrome(
    session.doc !== null,
  );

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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const ensurePageLayout = useCallback(
    async (
      doc: PDFDocumentProxy,
      pageNum: number,
      priority: JobPriority = 'high',
    ): Promise<PageLayout | null> => {
      if (pageNum < 1 || pageNum > doc.numPages) return null;
      const cached = layoutsRef.current.get(pageNum);
      if (cached) return cached;
      const existingPromise = inFlightPages.current.get(pageNum);
      if (existingPromise) return existingPromise;

      let jobPromise: Promise<PageLayout | null> | null = null;
      jobPromise = (async () => {
        try {
          const page = await doc.getPage(pageNum);
          const geometry = await extractPageGeometry(page, pageNum);
          const layout = await layoutWorkerClient.detect(geometry, priority);
          // Discard results if the user switched/closed the document while in flight
          if (activeDocRef.current !== null && activeDocRef.current !== doc) {
            return null;
          }
          layoutsRef.current.set(pageNum, layout);
          setLayouts(new Map(layoutsRef.current));
          return layout;
        } finally {
          if (jobPromise && inFlightPages.current.get(pageNum) === jobPromise) {
            inFlightPages.current.delete(pageNum);
          }
        }
      })();

      inFlightPages.current.set(pageNum, jobPromise);
      return jobPromise;
    },
    [],
  );

  useEffect(() => {
    if (!session.doc) return;
    layoutWorkerClient.cancelPending(true);
    void ensurePageLayout(session.doc, session.activePage, 'high');
    const bgPages = [
      session.activePage + 1,
      session.activePage - 1,
      session.activePage + 2,
    ].filter((p) => p >= 1 && p <= session.doc!.numPages);
    for (const p of bgPages) {
      void ensurePageLayout(session.doc, p, 'low');
    }
  }, [session.doc, session.activePage, ensurePageLayout]);

  useEffect(() => {
    if (!session.fingerprint || !session.fileName) return;
    const timer = window.setTimeout(() => {
      void readerPersistence.saveDocumentState({
        fingerprint: session.fingerprint!,
        fileName: session.fileName!,
        pageNumber: session.activePage,
        lineIndex: session.activeLineIndex,
        zoom: session.zoom,
        focusEnabled: session.focusEnabled,
        manualRulerEnabled: session.manualRulerEnabled,
        manualRulerPages: session.manualRulerPages,
        bookmarks,
        manualRulerY: session.manualRulerY,
        manualRulerHeight: session.manualRulerHeight,
        updatedAt: Date.now(),
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    session.fingerprint,
    session.fileName,
    session.activePage,
    session.activeLineIndex,
    session.zoom,
    session.focusEnabled,
    session.manualRulerEnabled,
    session.manualRulerPages,
    bookmarks,
    session.manualRulerY,
    session.manualRulerHeight,
  ]);

  const handleOpenFile = useCallback(
    async (file: File) => {
      searchGenerationRef.current += 1;
      layoutWorkerClient.cancelPending(false);
      dispatch({ type: 'LOAD_START' });
      try {
        const prevLoadingTask = session.loadingTask;
        const prevDoc = session.doc;

        const loaded = await loadLocalPdf(file);
        const fp = await computeDocumentFingerprint(loaded.doc, loaded.bytes);
        const saved = await readerPersistence.loadDocumentState(fp);
        const docOutline = await extractDocumentOutline(loaded.doc);

        if (prevLoadingTask || prevDoc) {
          await destroyLoadedPdf(prevLoadingTask, prevDoc);
        }

        activeDocRef.current = loaded.doc;
        layoutsRef.current = new Map();
        rawPageTextCacheRef.current = new Map();
        inFlightPages.current.clear();
        setLayouts(new Map());
        setOutline(docOutline);
        setOutlineOpen(false);
        setSearchQuery('');
        setSearchMatches([]);
        setSearchMatchIndex(0);
        setSearchProgress(null);
        setBookmarks(saved?.bookmarks ?? []);
        setReturnAnchor(null);

        const startPage = Math.min(
          loaded.pageCount,
          Math.max(1, saved?.pageNumber ?? 1),
        );
        const initialLayout = await ensurePageLayout(loaded.doc, startPage, 'high');

        let startLine = saved?.lineIndex ?? 0;
        if (initialLayout) {
          const nav = getNavigableIndices(initialLayout, settings.skipMarginalia);
          if (saved?.lineIndex !== undefined && initialLayout.lines[saved.lineIndex]) {
            startLine = saved.lineIndex;
          } else {
            startLine = nav[0] ?? 0;
          }
        }

        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
        const autoMobileZoom = isNarrow
          ? Math.min(
              1.25,
              Math.max(0.4, (window.innerWidth - 16) / (initialLayout?.width ?? 612)),
            )
          : 1.25;

        dispatch({
          type: 'LOAD_SUCCESS',
          doc: loaded.doc,
          loadingTask: loaded.loadingTask,
          fingerprint: fp,
          fileName: file.name,
          pageCount: loaded.pageCount,
          pageNumber: startPage,
          lineIndex: startLine,
          zoom: saved?.zoom ?? autoMobileZoom,
          focusEnabled: saved?.focusEnabled ?? true,
          manualRulerEnabled: (saved?.manualRulerPages ?? []).includes(startPage) || (saved?.manualRulerEnabled ?? false),
          manualRulerPages: saved?.manualRulerPages ?? [],
          manualRulerY: saved?.manualRulerY ?? 0.42,
          manualRulerHeight: saved?.manualRulerHeight ?? 44,
          announcement: `Opened ${file.name}, ${loaded.pageCount} pages. On page ${startPage}.`,
        });

        void saveRecentBook(
          {
            fingerprint: fp,
            fileName: file.name,
            pageNumber: startPage,
            pageCount: loaded.pageCount,
            updatedAt: Date.now(),
          },
          loaded.bytes,
        ).then(() => setRecentBooks(listRecentBooks()));
      } catch (err) {
        const readerErr = err as ReaderError;
        dispatch({
          type: 'LOAD_ERROR',
          error:
            readerErr && typeof readerErr.code === 'string'
              ? readerErr
              : {
                  code: 'load-failed',
                  title: 'Could not open PDF',
                  message:
                    err instanceof Error
                      ? err.message
                      : 'An unexpected error occurred while reading the file.',
                  canOfferManualRuler: false,
                },
        });
      }
    },
    [session.loadingTask, session.doc, ensurePageLayout, settings.skipMarginalia],
  );

  // PWA OS File Handler (window.launchQueue): open PDFs double-clicked from OS file manager
  useEffect(() => {
    const win = window as Window & { launchQueue?: LaunchQueueLike };
    if (!win.launchQueue) return;
    win.launchQueue.setConsumer((launchParams) => {
      const handle = launchParams.files?.[0];
      if (!handle) return;
      void handle.getFile().then((file) => handleOpenFile(file));
    });
  }, [handleOpenFile]);

  const handleCloseDocument = useCallback(async () => {
    searchGenerationRef.current += 1;
    layoutWorkerClient.cancelPending(false);
    const prevLoadingTask = session.loadingTask;
    const prevDoc = session.doc;
    activeDocRef.current = null;
    layoutsRef.current = new Map();
    rawPageTextCacheRef.current = new Map();
    inFlightPages.current.clear();
    setLayouts(new Map());
    setOutline([]);
    setOutlineOpen(false);
    setSearchQuery('');
    setSearchMatches([]);
    setSearchMatchIndex(0);
    setSearchProgress(null);
    setBookmarks([]);
    setReturnAnchor(null);
    setPacerActive(false);
    setReadAloudActive(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    dispatch({ type: 'CLOSE_DOCUMENT' });
    await destroyLoadedPdf(prevLoadingTask, prevDoc);
  }, [session.loadingTask, session.doc]);

  const handleOpenSample = useCallback(async () => {
    dispatch({ type: 'LOAD_START' });
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/on-attentive-reading.pdf`);
      if (!res.ok) throw new Error('Sample PDF unavailable');
      const blob = await res.blob();
      await handleOpenFile(
        new File([blob], 'on-attentive-reading.pdf', { type: 'application/pdf' }),
      );
    } catch {
      dispatch({
        type: 'LOAD_ERROR',
        error: {
          code: 'load-failed',
          title: 'Could not open sample PDF',
          message: 'The bundled sample PDF could not be loaded.',
          canOfferManualRuler: false,
        },
      });
    }
  }, [handleOpenFile]);

  const saveReturnAnchor = useCallback(
    (targetPage: number, targetLine: number, force = false) => {
      if (!session.doc) return;
      const lineDist = Math.abs(targetLine - session.activeLineIndex);
      if (!force && targetPage === session.activePage && lineDist < 5) return;
      if (targetPage === session.activePage && targetLine === session.activeLineIndex) return;
      const curLayout = layoutsRef.current.get(session.activePage);
      const curLine = curLayout?.lines[session.activeLineIndex];
      setReturnAnchor({
        pageNumber: session.activePage,
        lineIndex: session.activeLineIndex,
        snippet: (curLine?.text ?? '').slice(0, 60),
        createdAt: Date.now(),
      });
    },
    [session.doc, session.activePage, session.activeLineIndex],
  );

  const handleReturnToAnchor = useCallback(() => {
    if (!returnAnchor || !session.doc) return;
    playTick('anchor');
    dispatch({
      type: 'SET_POSITION',
      pageNumber: returnAnchor.pageNumber,
      lineIndex: returnAnchor.lineIndex,
      announcement: `Returned to page ${returnAnchor.pageNumber}, line ${returnAnchor.lineIndex + 1}.`,
    });
    setReturnAnchor(null);
  }, [returnAnchor, session.doc, playTick]);

  const handleJumpToPage = useCallback(
    async (pageNumber: number) => {
      if (!session.doc) return;
      const clamped = Math.min(session.doc.numPages, Math.max(1, pageNumber));
      saveReturnAnchor(clamped, 0, clamped !== session.activePage);
      const layout = await ensurePageLayout(session.doc, clamped, 'high');
      const nav = layout
        ? getNavigableIndices(layout, settings.skipMarginalia)
        : [];
      playTick('page');
      dispatch({
        type: 'SET_POSITION',
        pageNumber: clamped,
        lineIndex: nav[0] ?? 0,
        announcement: `Jumped to page ${clamped} of ${session.doc.numPages}.`,
      });
    },
    [session.doc, session.activePage, saveReturnAnchor, ensurePageLayout, settings.skipMarginalia, playTick],
  );

  // Debounced, cancellable full-document search with fast raw-text pre-filtering
  useEffect(() => {
    const doc = session.doc;
    const needle = searchQuery.trim().toLowerCase();
    const gen = ++searchGenerationRef.current;

    if (!doc || needle.length === 0) {
      setSearchMatches([]);
      setSearchMatchIndex(0);
      setSearchProgress(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void (async () => {
        const matches: CrossLineMatch[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          if (searchGenerationRef.current !== gen) return;
          if (doc.numPages > 20 && p % 10 === 0) {
            setSearchProgress(`${p}/${doc.numPages}…`);
          }

          let layout = layoutsRef.current.get(p) ?? null;
          if (!layout) {
            let rawJoined = rawPageTextCacheRef.current.get(p);
            if (rawJoined === undefined) {
              const page = await doc.getPage(p);
              if (searchGenerationRef.current !== gen) return;
              const tc = await page.getTextContent({ includeMarkedContent: false });
              rawJoined = tc.items
                .map((it) => ('str' in it ? it.str : ''))
                .join(' ')
                .toLowerCase();
              rawPageTextCacheRef.current.set(p, rawJoined);
            }
            const dehyphenated = rawJoined.replace(/-\s+/g, '');
            if (!rawJoined.includes(needle) && !dehyphenated.includes(needle)) continue;
            layout = await ensurePageLayout(doc, p, 'low');
          }

          if (!layout || searchGenerationRef.current !== gen) continue;
          matches.push(...findCrossLineMatches(layout, needle));
        }

        if (searchGenerationRef.current !== gen) return;
        setSearchProgress(null);
        setSearchMatches(matches);
        setSearchMatchIndex(0);
        if (matches[0]) {
          dispatch({
            type: 'SET_POSITION',
            pageNumber: matches[0].pageNumber,
            lineIndex: matches[0].lineIndex,
            announcement: `${matches.length} search ${matches.length === 1 ? 'match' : 'matches'} found. On page ${matches[0].pageNumber}.`,
          });
        }
      })();
    }, 180);

    return () => window.clearTimeout(timer);
  }, [session.doc, searchQuery, ensurePageLayout]);

  const handleSearchStep = useCallback(
    (direction: 1 | -1) => {
      if (searchMatches.length === 0) return;
      const nextIdx =
        (searchMatchIndex + direction + searchMatches.length) %
        searchMatches.length;
      setSearchMatchIndex(nextIdx);
      const match = searchMatches[nextIdx];
      if (match) {
        saveReturnAnchor(match.pageNumber, match.lineIndex, true);
        dispatch({
          type: 'SET_POSITION',
          pageNumber: match.pageNumber,
          lineIndex: match.lineIndex,
        });
      }
    },
    [searchMatches, searchMatchIndex, saveReturnAnchor],
  );

  const handleFitWidth = useCallback(() => {
    const layout = layoutsRef.current.get(session.activePage);
    const pageW = layout?.width ?? 612;
    const availW = Math.max(320, window.innerWidth - 64);
    dispatch({ type: 'SET_ZOOM', zoom: availW / pageW });
  }, [session.activePage]);

  const handleFitPage = useCallback(() => {
    const layout = layoutsRef.current.get(session.activePage);
    const pageW = layout?.width ?? 612;
    const pageH = layout?.height ?? 792;
    const availW = Math.max(320, window.innerWidth - 64);
    const availH = Math.max(360, window.innerHeight - 110);
    dispatch({ type: 'SET_ZOOM', zoom: Math.min(availW / pageW, availH / pageH) });
  }, [session.activePage]);

  const handleCropMargins = useCallback(() => {
    const layout = layoutsRef.current.get(session.activePage);
    const contentW = layout?.contentBounds?.width ?? (layout?.width ?? 612) * 0.72;
    const availW = Math.max(320, window.innerWidth - 48);
    dispatch({ type: 'SET_ZOOM', zoom: availW / Math.max(120, contentW + 24) });
    dispatch({ type: 'ANNOUNCE', message: 'Cropped to content width.' });
  }, [session.activePage]);

  const handleBookmarkLine = useCallback(() => {
    const layout = layoutsRef.current.get(session.activePage);
    const line = layout?.lines[session.activeLineIndex];
    if (!line) return;
    const id = `${session.activePage}:${session.activeLineIndex}`;
    setBookmarks((prev) => {
      if (prev.some((b) => b.id === id)) {
        dispatch({ type: 'ANNOUNCE', message: `Removed bookmark on page ${session.activePage}.` });
        return prev.filter((b) => b.id !== id);
      }
      dispatch({ type: 'ANNOUNCE', message: `Bookmarked line on page ${session.activePage}.` });
      return [
        ...prev,
        {
          id,
          pageNumber: session.activePage,
          lineIndex: session.activeLineIndex,
          text: line.text,
          createdAt: Date.now(),
        },
      ];
    });
  }, [session.activePage, session.activeLineIndex]);

  const handleExportBookmarks = useCallback(() => {
    if (bookmarks.length === 0) return;
    const md = [
      `# ${session.fileName ?? 'Document'} — LineFocus Bookmarks`,
      '',
      ...bookmarks
        .slice()
        .sort((a, b) => a.pageNumber - b.pageNumber || a.lineIndex - b.lineIndex)
        .map((b) => `- **Page ${b.pageNumber} (Line ${b.lineIndex + 1})**: ${b.text}`),
      '',
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(session.fileName ?? 'linefocus').replace(/\.pdf$/i, '')}-bookmarks.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, [bookmarks, session.fileName]);

  const highlightedLinesByPage = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (const m of searchMatches) {
      let set = map.get(m.pageNumber);
      if (!set) {
        set = new Set<number>();
        map.set(m.pageNumber, set);
      }
      for (const idx of m.spannedLineIndices) set.add(idx);
    }
    return map;
  }, [searchMatches]);

  const stepLine = useCallback(
    async (direction: 1 | -1) => {
      if (!session.doc) return;
      hideChromeForReading();

      const currentLayout =
        layoutsRef.current.get(session.activePage) ??
        (await ensurePageLayout(session.doc, session.activePage, 'high'));

      if (currentLayout) {
        const nav = getNavigableIndices(currentLayout, settings.skipMarginalia);
        const pos = nav.indexOf(session.activeLineIndex);
        if (pos !== -1) {
          const nextPos = pos + direction;
          if (nextPos >= 0 && nextPos < nav.length) {
            const targetIdx = nav[nextPos]!;
            const targetLine = currentLayout.lines[targetIdx];
            playTick(targetLine?.startsParagraph ? 'paragraph' : 'line');
            dispatch({
              type: 'SET_POSITION',
              pageNumber: session.activePage,
              lineIndex: targetIdx,
            });
            return;
          }
        } else if (nav.length > 0) {
          const target =
            direction > 0
              ? nav.find((idx) => idx > session.activeLineIndex)
              : [...nav].reverse().find((idx) => idx < session.activeLineIndex);
          if (target !== undefined) {
            dispatch({
              type: 'SET_POSITION',
              pageNumber: session.activePage,
              lineIndex: target,
            });
            return;
          }
        }
      }

      let candidatePage = session.activePage + direction;
      let skippedBlank = 0;

      while (candidatePage >= 1 && candidatePage <= session.doc.numPages) {
        const nextLayout =
          layoutsRef.current.get(candidatePage) ??
          (await ensurePageLayout(session.doc, candidatePage, 'high'));

        if (!nextLayout) break;

        if (nextLayout.reliability.reason === 'blank' && nextLayout.lines.length === 0) {
          skippedBlank += 1;
          candidatePage += direction;
          continue;
        }

        const nav = getNavigableIndices(nextLayout, settings.skipMarginalia);
        const targetLine =
          direction > 0 ? (nav[0] ?? 0) : (nav[nav.length - 1] ?? 0);
        playTick('page');

        dispatch({
          type: 'SET_POSITION',
          pageNumber: candidatePage,
          lineIndex: targetLine,
          announcement:
            skippedBlank > 0
              ? `Page ${candidatePage} of ${session.doc.numPages} (skipped ${skippedBlank} blank ${skippedBlank === 1 ? 'page' : 'pages'}).`
              : `Page ${candidatePage} of ${session.doc.numPages}.`,
        });
        return;
      }
    },
    [
      session.doc,
      session.activePage,
      session.activeLineIndex,
      ensurePageLayout,
      settings.skipMarginalia,
      hideChromeForReading,
    ],
  );

  const stepParagraph = useCallback(
    async (direction: 1 | -1) => {
      if (!session.doc) return;
      hideChromeForReading();

      const currentLayout =
        layoutsRef.current.get(session.activePage) ??
        (await ensurePageLayout(session.doc, session.activePage, 'high'));

      if (currentLayout) {
        const nav = getNavigableIndices(currentLayout, settings.skipMarginalia);
        const paraStarts = nav.filter((idx) => currentLayout.lines[idx]?.startsParagraph);

        if (direction > 0) {
          const nextPara = paraStarts.find((idx) => idx > session.activeLineIndex);
          if (nextPara !== undefined) {
            dispatch({
              type: 'SET_POSITION',
              pageNumber: session.activePage,
              lineIndex: nextPara,
            });
            return;
          }
        } else {
          const prevPara = [...paraStarts]
            .reverse()
            .find((idx) => idx < session.activeLineIndex);
          if (prevPara !== undefined) {
            dispatch({
              type: 'SET_POSITION',
              pageNumber: session.activePage,
              lineIndex: prevPara,
            });
            return;
          }
        }
      }

      await stepLine(direction);
    },
    [
      session.doc,
      session.activePage,
      session.activeLineIndex,
      ensurePageLayout,
      settings.skipMarginalia,
      hideChromeForReading,
      stepLine,
    ],
  );

  const updateSettings = useCallback((patch: Partial<GlobalSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void readerPersistence.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const handleDeleteAllData = useCallback(async () => {
    await readerPersistence.deleteAllData();
    await clearAllRecentBooks();
    setRecentBooks([]);
    setSettings(DEFAULT_GLOBAL_SETTINGS);
    dispatch({
      type: 'ANNOUNCE',
      message: 'All locally stored reading data and settings have been deleted.',
    });
  }, []);


  // Gentle Word-Weighted WPM Auto-Pacer (dwell time proportional to each line's word count)
  useEffect(() => {
    if (!pacerActive || !session.doc || session.manualRulerEnabled) return;
    const layout = layoutsRef.current.get(session.activePage);
    const activeLine = layout?.lines[session.activeLineIndex];
    const wordCount = Math.max(
      2,
      (activeLine?.text ?? '').split(/\s+/).filter(Boolean).length,
    );
    const dwellMs = Math.max(450, Math.round((wordCount / settings.pacerWpm) * 60_000));
    const timer = window.setTimeout(() => {
      void stepLine(1);
    }, dwellMs);
    const onVis = () => {
      if (document.hidden) setPacerActive(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [
    pacerActive,
    session.doc,
    session.manualRulerEnabled,
    session.activePage,
    session.activeLineIndex,
    settings.pacerWpm,
    stepLine,
  ]);

  // 100% Local Read-Along via browser/OS Web Speech API (zero network calls)
  useEffect(() => {
    if (
      !readAloudActive ||
      !session.doc ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }
    const layout = layoutsRef.current.get(session.activePage);
    const line = layout?.lines[session.activeLineIndex];
    if (!line || !line.text.trim()) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(line.text);
    let cancelled = false;
    utterance.onend = () => {
      if (!cancelled) void stepLine(1);
    };
    utterance.onerror = () => {
      if (!cancelled) setReadAloudActive(false);
    };
    window.speechSynthesis.speak(utterance);

    return () => {
      cancelled = true;
      window.speechSynthesis.cancel();
    };
  }, [readAloudActive, session.doc, session.activePage, session.activeLineIndex, stepLine]);


  const handleApplyProfile = useCallback(
    (profile: 'deep-study' | 'skim' | 'night') => {
      if (profile === 'deep-study') {
        updateSettings({
          clearLines: 1,
          focusStyle: 'dim',
          dimmingStrength: 0.72,
          keepBlocksTogether: true,
        });
      } else if (profile === 'skim') {
        updateSettings({
          clearLines: 3,
          focusStyle: 'curtain',
          dimmingStrength: 0.55,
          pacerWpm: 320,
        });
      } else {
        updateSettings({
          theme: 'dark',
          themePageCanvas: true,
          dimmingStrength: 0.78,
          rulerTint: 'amber',
        });
      }
      dispatch({ type: 'ANNOUNCE', message: `Applied ${profile} reading profile.` });
    },
    [updateSettings],
  );

  const shortcutHandlers = useMemo(
    () => ({
      enabled: session.doc !== null,
      manualRulerEnabled: session.manualRulerEnabled,
      onNextLine: () => void stepLine(1),
      onPrevLine: () => void stepLine(-1),
      onNextParagraph: () => void stepParagraph(1),
      onPrevParagraph: () => void stepParagraph(-1),
      onToggleFocus: () => dispatch({ type: 'TOGGLE_FOCUS' }),
      onToggleManualRuler: () => dispatch({ type: 'TOGGLE_MANUAL_RULER' }),
      onToggleMaskNextLine: () => {
        updateSettings({ maskNextLine: !settings.maskNextLine });
        dispatch({
          type: 'ANNOUNCE',
          message: !settings.maskNextLine
            ? 'Active-recall mask enabled for next line.'
            : 'Active-recall mask disabled.',
        });
      },
      onReturnToAnchor: handleReturnToAnchor,
      onBookmarkLine: handleBookmarkLine,
      onTogglePacer: () => {
        setReadAloudActive(false);
        setPacerActive((prev) => !prev);
      },
      onOpenPalette: () => setPaletteOpen((prev) => !prev),
      onSetClearLines: (count: ClearLinesCount) => {
        updateSettings({ clearLines: count });
        dispatch({ type: 'CLEAR_LINES_ANNOUNCED', count });
      },
      onShiftRevealChange: (revealed: boolean) =>
        dispatch({ type: 'SET_SHIFT_REVEALED', revealed }),
      onZoomIn: () => dispatch({ type: 'SET_ZOOM', zoom: session.zoom + 0.15 }),
      onZoomOut: () => dispatch({ type: 'SET_ZOOM', zoom: session.zoom - 0.15 }),
      onZoomReset: () => dispatch({ type: 'SET_ZOOM', zoom: 1.0 }),
      onNudgeRuler: (deltaPx: number) => {
        hideChromeForReading();
        const vh = Math.max(1, window.innerHeight);
        dispatch({
          type: 'SET_MANUAL_RULER_Y',
          yRatio: session.manualRulerY + deltaPx / vh,
        });
      },
      onResizeRuler: (deltaPx: number) =>
        dispatch({
          type: 'SET_MANUAL_RULER_HEIGHT',
          heightPx: session.manualRulerHeight + deltaPx,
        }),
      onShowChrome: () => {
        setOutlineOpen(false);
        showChrome();
      },
    }),
    [
      session.doc,
      session.manualRulerEnabled,
    session.manualRulerPages,
    bookmarks,
      session.zoom,
      session.manualRulerY,
      session.manualRulerHeight,
      stepLine,
      stepParagraph,
      handleBookmarkLine,
      handleReturnToAnchor,
      settings.maskNextLine,
      updateSettings,
      hideChromeForReading,
      showChrome,
    ],
  );

  useKeyboardShortcuts(shortcutHandlers);

  const activeLayout = layouts.get(session.activePage) ?? null;
  const activeLine = activeLayout?.lines[session.activeLineIndex] ?? null;

  const rhythm = useReadingRhythm({
    enabled: session.doc !== null && !session.manualRulerEnabled,
    documentKey: session.fingerprint,
    pageNumber: session.activePage,
    pageCount: session.pageCount,
    lineIndex: session.activeLineIndex,
    linesOnPage: Math.max(1, activeLayout?.lines.length ?? 30),
    activeLineText: activeLine?.text ?? '',
    driftGuardEnabled: settings.driftGuard,
    fallbackWpm: settings.pacerWpm,
  });

  // Active sweep cursor duration (during WPM auto-pacer or local Web Speech read-along)
  const sweepDurationMs = useMemo(() => {
    if (!pacerActive && !readAloudActive) return null;
    const wc = Math.max(2, (activeLine?.text ?? '').split(/\s+/).filter(Boolean).length);
    const rateWpm = readAloudActive ? 175 : settings.pacerWpm;
    return Math.max(450, Math.round((wc / rateWpm) * 60_000));
  }, [pacerActive, readAloudActive, activeLine?.text, settings.pacerWpm]);

  const advisoryMessage =
    activeLayout &&
    !activeLayout.reliability.reliable &&
    !session.manualRulerEnabled &&
    session.dismissedAdvisoryPage !== session.activePage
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
      {session.doc !== null && (
      <Toolbar
        visible={chromeVisible}
        fileName={session.fileName}
        activePage={session.activePage}
        pageCount={session.pageCount}
        zoom={session.zoom}
        focusEnabled={session.focusEnabled}
        manualRulerEnabled={session.manualRulerEnabled}
        debugEnabled={session.debugEnabled}
        outlineOpen={outlineOpen}
        hasOutline={outline.length > 0}
        settings={settings}
        searchQuery={searchQuery}
        searchMatchIndex={searchMatchIndex}
        searchMatchCount={searchMatches.length}
        searchProgress={searchProgress}
        onFocusInside={showChrome}
        onOpenFile={(file) => void handleOpenFile(file)}
        onCloseDocument={() => void handleCloseDocument()}
        onToggleOutline={() => setOutlineOpen((prev) => !prev)}
        onJumpToPage={(p) => void handleJumpToPage(p)}
        onSearchQueryChange={setSearchQuery}
        onSearchStep={handleSearchStep}
        onToggleFocus={() => dispatch({ type: 'TOGGLE_FOCUS' })}
        onToggleManualRuler={() => dispatch({ type: 'TOGGLE_MANUAL_RULER' })}
        onToggleDebug={() => dispatch({ type: 'TOGGLE_DEBUG' })}
        onChangeZoom={(zoom) => dispatch({ type: 'SET_ZOOM', zoom })}
        onFitWidth={handleFitWidth}
        onFitPage={handleFitPage}
        onCropMargins={handleCropMargins}
        bookmarkCount={bookmarks.length}
        onBookmarkLine={handleBookmarkLine}
        onExportBookmarks={handleExportBookmarks}
        pacerActive={pacerActive}
        readAloudActive={readAloudActive}
        onTogglePacer={() => {
          setReadAloudActive(false);
          setPacerActive((prev) => !prev);
        }}
        onToggleReadAloud={() => {
          setPacerActive(false);
          setReadAloudActive((prev) => !prev);
        }}
        onOpenPalette={() => setPaletteOpen(true)}
        onChangeTheme={(theme: ThemeMode) => updateSettings({ theme })}
        onChangeDimming={(dimmingStrength) => updateSettings({ dimmingStrength })}
        onChangeClearLines={(clearLines) => updateSettings({ clearLines })}
        onUpdateSettings={updateSettings}
        onDeleteAllData={() => void handleDeleteAllData()}
      />
      )}

      <OutlineDrawer
        open={outlineOpen && session.doc !== null}
        items={outline}
        activePage={session.activePage}
        onSelectPage={(p) => void handleJumpToPage(p)}
        onClose={() => setOutlineOpen(false)}
      />

      <OnboardingHint
        visible={!settings.onboardingDismissed && session.doc !== null}
        onDismiss={() => updateSettings({ onboardingDismissed: true })}
      />

      <ErrorBanner
        error={session.error}
        advisoryMessage={advisoryMessage}
        storageWarning={storageWarning}
        showManualRulerAction={Boolean(activeLayout?.reliability.suggestManualRuler)}
        onEnableManualRuler={() =>
          dispatch({ type: 'TOGGLE_MANUAL_RULER', force: true })
        }
        onDismissError={() => dispatch({ type: 'DISMISS_ERROR' })}
        onDismissAdvisory={() =>
          dispatch({ type: 'DISMISS_ADVISORY', pageNumber: session.activePage })
        }
        onDismissStorageWarning={() => setStorageWarning(null)}
      />

      {session.loading && (
        <div className="loading-state" role="status" aria-live="polite">
          Opening PDF locally…
        </div>
      )}

      {!session.loading && !session.doc && (
        <EmptyState
          recentBooks={recentBooks}
          onOpenFile={(file) => void handleOpenFile(file)}
          onOpenSample={() => void handleOpenSample()}
          onOpenRecent={(book) => {
            void loadRecentBookFile(book).then((file) => {
              if (file) void handleOpenFile(file);
            });
          }}
        />
      )}

      {!session.loading && session.doc && (
        <ReaderView
          doc={session.doc}
          pageCount={session.pageCount}
          layouts={layouts}
          activePage={session.activePage}
          activeLineIndex={session.activeLineIndex}
          zoom={session.zoom}
          focusEnabled={session.focusEnabled}
          focusStyle={settings.focusStyle}
          rulerTint={settings.rulerTint}
          keepBlocksTogether={settings.keepBlocksTogether}
          parafovealLookahead={settings.parafovealLookahead}
          coolingTrail={settings.coolingTrail}
          driftGuardActive={rhythm.isDrifting}
          maskNextLine={settings.maskNextLine}
          isRapidStepping={rhythm.isRapidStepping}
          stepToken={rhythm.stepToken}
          sweepDurationMs={sweepDurationMs}
          manualRulerEnabled={session.manualRulerEnabled}
          wheelStepsLine={settings.wheelStepsLine}
          followCursor={settings.followCursor}
          clearLines={settings.clearLines}
          dimmingStrength={settings.dimmingStrength}
          shiftRevealed={session.shiftRevealed}
          debugEnabled={session.debugEnabled}
          themePageCanvas={settings.themePageCanvas}
          darkCanvasMode={settings.darkCanvasMode}
          highlightedLinesByPage={highlightedLinesByPage}
          onChangeClearLines={(clearLines) => updateSettings({ clearLines })}
          onJumpToLine={(pageNumber, lineIndex) => {
            saveReturnAnchor(pageNumber, lineIndex, false);
            dispatch({ type: 'SET_POSITION', pageNumber, lineIndex });
          }}
          onStepLine={(dir) => void stepLine(dir)}
        />
      )}

      <AmbientEdgeRibbon
        visible={session.doc !== null}
        progressRatio={rhythm.progressRatio}
        minutesLeft={rhythm.estimatedMinutesLeft}
        pageNumber={session.activePage}
        pageCount={session.pageCount}
        heatSpots={rhythm.heatSpots}
        onJumpToHeatSpot={(pageNumber, lineIndex) => {
          saveReturnAnchor(pageNumber, lineIndex, true);
          dispatch({ type: 'SET_POSITION', pageNumber, lineIndex });
        }}
      />

      <AnchorReturnTab
        anchor={session.doc ? returnAnchor : null}
        onReturn={handleReturnToAnchor}
        onDismiss={() => setReturnAnchor(null)}
      />

      <ManualRuler
        enabled={session.doc !== null && session.manualRulerEnabled}
        yRatio={session.manualRulerY}
        heightPx={session.manualRulerHeight}
        dimmingStrength={settings.dimmingStrength}
        revealed={session.shiftRevealed}
        onChangeYRatio={(yRatio) => dispatch({ type: 'SET_MANUAL_RULER_Y', yRatio })}
        onChangeHeightPx={(heightPx) =>
          dispatch({ type: 'SET_MANUAL_RULER_HEIGHT', heightPx })
        }
      />

      {session.doc && !session.manualRulerEnabled && (
        <div
          className="floating-stepper"
          role="group"
          aria-label="Line navigation controls"
          data-testid="floating-stepper"
        >
          <button
            type="button"
            className="floating-step-btn"
            aria-label="Previous line"
            title="Previous line (↑)"
            onClick={() => void stepLine(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="floating-step-btn"
            aria-label="Next line"
            title="Next line (↓ or Space)"
            onClick={() => void stepLine(1)}
          >
            ↓
          </button>
          <button
            type="button"
            className={`floating-step-btn floating-peek-btn ${session.shiftRevealed ? 'is-active' : ''}`}
            aria-label="Hold to reveal full page"
            title="Hold to peek at the full page (Shift)"
            onPointerDown={(e) => {
              e.preventDefault();
              dispatch({ type: 'SET_SHIFT_REVEALED', revealed: true });
            }}
            onPointerUp={() => dispatch({ type: 'SET_SHIFT_REVEALED', revealed: false })}
            onPointerLeave={() => dispatch({ type: 'SET_SHIFT_REVEALED', revealed: false })}
            onPointerCancel={() => dispatch({ type: 'SET_SHIFT_REVEALED', revealed: false })}
          >
            Peek
          </button>
          <button
            type="button"
            className={`floating-step-btn floating-wheel-btn ${settings.wheelStepsLine ? 'is-active' : ''}`}
            aria-pressed={settings.wheelStepsLine}
            title="Toggle scroll-wheel line stepping"
            onClick={() =>
              updateSettings({ wheelStepsLine: !settings.wheelStepsLine })
            }
          >
            Wheel
          </button>
        </div>
      )}

      <CommandPalette
        open={paletteOpen && session.doc !== null}
        outline={outline}
        bookmarks={bookmarks}
        onClose={() => setPaletteOpen(false)}
        onApplyProfile={handleApplyProfile}
        onJumpToPage={(p) => void handleJumpToPage(p)}
        onJumpToLine={(pageNumber, lineIndex) =>
          dispatch({ type: 'SET_POSITION', pageNumber, lineIndex })
        }
        onCropMargins={handleCropMargins}
        onTogglePacer={() => {
          setReadAloudActive(false);
          setPacerActive((prev) => !prev);
        }}
        onToggleReadAloud={() => {
          setPacerActive(false);
          setReadAloudActive((prev) => !prev);
        }}
        onToggleManualRuler={() => dispatch({ type: 'TOGGLE_MANUAL_RULER' })}
        onToggleMaskNextLine={() =>
          updateSettings({ maskNextLine: !settings.maskNextLine })
        }
        onToggleTactileAudio={() =>
          updateSettings({ tactileAudio: !settings.tactileAudio })
        }
        onExportBookmarks={handleExportBookmarks}
      />

      <LiveRegion announcement={session.announcement} />
    </div>
  );
};
