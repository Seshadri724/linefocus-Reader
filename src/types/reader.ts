export type ThemeMode = 'light' | 'sepia' | 'dark' | 'high-contrast';

export type ClearLinesCount = 1 | 3 | 5;

export type FocusStyle = 'dim' | 'curtain' | 'highlight' | 'underline';

export type ZoomMode = 'custom' | 'fit-width' | 'fit-page' | 'crop-margins';

export type RulerTint = 'none' | 'amber' | 'sage' | 'blue';

export type DarkCanvasMode = 'invert' | 'warm-paper' | 'none';

export interface LineBookmark {
  id: string;
  pageNumber: number;
  lineIndex: number;
  text: string;
  createdAt: number;
}

export interface ReturnAnchor {
  pageNumber: number;
  lineIndex: number;
  snippet: string;
  createdAt: number;
}

export interface HeatSpot {
  key: string;
  pageNumber: number;
  lineIndex: number;
  progressRatio: number;
  text: string;
  score: number;
}

export interface GlobalSettings {
  theme: ThemeMode;
  dimmingStrength: number;
  clearLines: ClearLinesCount;
  focusStyle: FocusStyle;
  rulerTint: RulerTint;
  keepBlocksTogether: boolean;
  pacerWpm: number;
  skipMarginalia: boolean;
  themePageCanvas: boolean;
  darkCanvasMode: DarkCanvasMode;
  wheelStepsLine: boolean;
  followCursor: boolean;
  onboardingDismissed: boolean;
  parafovealLookahead: boolean;
  coolingTrail: boolean;
  driftGuard: boolean;
  maskNextLine: boolean;
  tactileAudio: boolean;
}

export interface DocumentReadingState {
  fingerprint: string;
  fileName: string;
  pageNumber: number;
  lineIndex: number;
  zoom: number;
  zoomMode?: ZoomMode;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  /** Pages where Manual Ruler is pinned instead of document-wide all-or-nothing. */
  manualRulerPages?: number[];
  bookmarks?: LineBookmark[];
  manualRulerY: number;
  manualRulerHeight: number;
  updatedAt: number;
}

export interface RecentBookMeta {
  fingerprint: string;
  fileName: string;
  pageNumber: number;
  pageCount: number;
  updatedAt: number;
}

export type ReaderErrorCode =
  | 'encrypted'
  | 'corrupt'
  | 'empty'
  | 'too-large'
  | 'invalid-type'
  | 'load-failed';

export interface ReaderError {
  code: ReaderErrorCode;
  title: string;
  message: string;
  canOfferManualRuler: boolean;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  theme: 'light',
  dimmingStrength: 0.68,
  clearLines: 1,
  focusStyle: 'dim',
  rulerTint: 'none',
  keepBlocksTogether: true,
  pacerWpm: 240,
  skipMarginalia: true,
  themePageCanvas: true,
  darkCanvasMode: 'warm-paper',
  wheelStepsLine: false,
  followCursor: false,
  onboardingDismissed: false,
  parafovealLookahead: true,
  coolingTrail: true,
  driftGuard: true,
  maskNextLine: false,
  tactileAudio: false,
};
