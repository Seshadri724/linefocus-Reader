import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import type { ClearLinesCount, ReaderError } from '../../types/reader.ts';

export interface ReaderSessionState {
  doc: PDFDocumentProxy | null;
  loadingTask: PDFDocumentLoadingTask | null;
  fingerprint: string | null;
  fileName: string | null;
  pageCount: number;
  loading: boolean;
  error: ReaderError | null;
  activePage: number;
  activeLineIndex: number;
  zoom: number;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  manualRulerPages: number[];
  manualRulerY: number;
  manualRulerHeight: number;
  shiftRevealed: boolean;
  debugEnabled: boolean;
  dismissedAdvisoryPage: number | null;
  announcement: string;
}

export type SessionAction =
  | { type: 'LOAD_START' }
  | {
      type: 'LOAD_SUCCESS';
      doc: PDFDocumentProxy;
      loadingTask: PDFDocumentLoadingTask;
      fingerprint: string;
      fileName: string;
      pageCount: number;
      pageNumber: number;
      lineIndex: number;
      zoom: number;
      focusEnabled: boolean;
      manualRulerEnabled: boolean;
      manualRulerPages: number[];
      manualRulerY: number;
      manualRulerHeight: number;
      announcement: string;
    }
  | { type: 'LOAD_ERROR'; error: ReaderError }
  | { type: 'CLOSE_DOCUMENT' }
  | { type: 'DISMISS_ERROR' }
  | { type: 'SET_POSITION'; pageNumber: number; lineIndex: number; announcement?: string }
  | { type: 'SET_ZOOM'; zoom: number }
  | { type: 'TOGGLE_FOCUS' }
  | { type: 'TOGGLE_MANUAL_RULER'; force?: boolean }
  | { type: 'SET_MANUAL_RULER_Y'; yRatio: number }
  | { type: 'SET_MANUAL_RULER_HEIGHT'; heightPx: number }
  | { type: 'SET_SHIFT_REVEALED'; revealed: boolean }
  | { type: 'TOGGLE_DEBUG' }
  | { type: 'DISMISS_ADVISORY'; pageNumber: number }
  | { type: 'ANNOUNCE'; message: string }
  | { type: 'CLEAR_LINES_ANNOUNCED'; count: ClearLinesCount };

export function createInitialSessionState(debugFromUrl = false): ReaderSessionState {
  return {
    doc: null,
    loadingTask: null,
    fingerprint: null,
    fileName: null,
    pageCount: 0,
    loading: false,
    error: null,
    activePage: 1,
    activeLineIndex: 0,
    zoom: 1.25,
    focusEnabled: true,
    manualRulerEnabled: false,
    manualRulerPages: [],
    manualRulerY: 0.42,
    manualRulerHeight: 44,
    shiftRevealed: false,
    debugEnabled: debugFromUrl,
    dismissedAdvisoryPage: null,
    announcement: '',
  };
}

export function sessionReducer(
  state: ReaderSessionState,
  action: SessionAction,
): ReaderSessionState {
  switch (action.type) {
    case 'LOAD_START':
      return {
        ...state,
        loading: true,
        error: null,
        dismissedAdvisoryPage: null,
      };
    case 'LOAD_SUCCESS':
      return {
        ...state,
        loading: false,
        error: null,
        doc: action.doc,
        loadingTask: action.loadingTask,
        fingerprint: action.fingerprint,
        fileName: action.fileName,
        pageCount: action.pageCount,
        activePage: action.pageNumber,
        activeLineIndex: action.lineIndex,
        zoom: action.zoom,
        focusEnabled: action.focusEnabled,
        manualRulerEnabled: action.manualRulerEnabled,
        manualRulerPages: action.manualRulerPages,
        manualRulerY: action.manualRulerY,
        manualRulerHeight: action.manualRulerHeight,
        announcement: action.announcement,
      };
    case 'LOAD_ERROR':
      return {
        ...state,
        loading: false,
        error: action.error,
      };
    case 'CLOSE_DOCUMENT':
      return {
        ...createInitialSessionState(state.debugEnabled),
        announcement: 'Document closed.',
      };
    case 'DISMISS_ERROR':
      return { ...state, error: null };
    case 'SET_POSITION': {
      const pageChanged = action.pageNumber !== state.activePage;
      return {
        ...state,
        activePage: action.pageNumber,
        activeLineIndex: action.lineIndex,
        manualRulerEnabled: pageChanged
          ? state.manualRulerPages.includes(action.pageNumber)
          : state.manualRulerEnabled,
        dismissedAdvisoryPage: pageChanged ? null : state.dismissedAdvisoryPage,
        announcement: action.announcement ?? state.announcement,
      };
    }
    case 'SET_ZOOM':
      return {
        ...state,
        zoom: Math.min(2.5, Math.max(0.4, Math.round(action.zoom * 100) / 100)),
      };
    case 'TOGGLE_FOCUS': {
      if (state.manualRulerEnabled) {
        return {
          ...state,
          manualRulerEnabled: false,
          manualRulerPages: state.manualRulerPages.filter((p) => p !== state.activePage),
          focusEnabled: true,
          announcement: `Line focus restored for page ${state.activePage}.`,
        };
      }
      const next = !state.focusEnabled;
      return {
        ...state,
        focusEnabled: next,
        announcement: next ? 'Line focus enabled.' : 'Line focus disabled.',
      };
    }
    case 'TOGGLE_MANUAL_RULER': {
      const next = action.force ?? !state.manualRulerEnabled;
      const pages = next
        ? Array.from(new Set([...state.manualRulerPages, state.activePage]))
        : state.manualRulerPages.filter((p) => p !== state.activePage);
      return {
        ...state,
        manualRulerEnabled: next,
        manualRulerPages: pages,
        announcement: next
          ? `Manual ruler pinned for page ${state.activePage}.`
          : `Line focus restored for page ${state.activePage}.`,
      };
    }
    case 'SET_MANUAL_RULER_Y':
      return {
        ...state,
        manualRulerY: Math.min(0.92, Math.max(0.08, action.yRatio)),
      };
    case 'SET_MANUAL_RULER_HEIGHT':
      return {
        ...state,
        manualRulerHeight: Math.min(240, Math.max(20, action.heightPx)),
      };
    case 'SET_SHIFT_REVEALED':
      return state.shiftRevealed === action.revealed
        ? state
        : { ...state, shiftRevealed: action.revealed };
    case 'TOGGLE_DEBUG':
      return { ...state, debugEnabled: !state.debugEnabled };
    case 'DISMISS_ADVISORY':
      return { ...state, dismissedAdvisoryPage: action.pageNumber };
    case 'ANNOUNCE':
      return { ...state, announcement: action.message };
    case 'CLEAR_LINES_ANNOUNCED':
      return {
        ...state,
        announcement: `Showing ${action.count} clear ${action.count === 1 ? 'line' : 'lines'}.`,
      };
    default:
      return state;
  }
}
