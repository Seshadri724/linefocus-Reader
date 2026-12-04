export type ThemeMode = 'light' | 'sepia' | 'dark';

export type ClearLinesCount = 1 | 3 | 5;

export interface GlobalSettings {
  theme: ThemeMode;
  /** Dimming scrim opacity from 0.25 to 0.90 (default 0.68). */
  dimmingStrength: number;
  clearLines: ClearLinesCount;
  /** Whether to skip running headers and page numbers during keyboard stepping. */
  skipMarginalia: boolean;
  /** Whether to tint/invert the PDF canvas in sepia/dark themes. */
  themePageCanvas: boolean;
}

export interface DocumentReadingState {
  fingerprint: string;
  fileName: string;
  pageNumber: number;
  /** Active line index within the page's visual lines array. */
  lineIndex: number;
  zoom: number;
  focusEnabled: boolean;
  manualRulerEnabled: boolean;
  manualRulerY: number; // viewport ratio 0..1
  manualRulerHeight: number; // px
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
  skipMarginalia: true,
  themePageCanvas: false,
};
