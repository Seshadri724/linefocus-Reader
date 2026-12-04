export type PageRotation = 0 | 90 | 180 | 270;

export interface RawTextItem {
  str: string;
  dir?: string;
  width: number;
  height: number;
  transform: readonly [number, number, number, number, number, number];
  fontName?: string;
  hasEOL?: boolean;
}

export interface PageGeometryInput {
  pageNumber: number;
  width: number;
  height: number;
  rotation: PageRotation;
  items: readonly RawTextItem[];
  /** True when the PDF page operator list contains images or vector paths. */
  hasVisualContent?: boolean;
}

export interface NormalizedFragment {
  text: string;
  x: number;
  y: number; // top in upright page space (origin top-left)
  width: number;
  height: number;
  baselineY: number; // baseline in upright page space
  fontSize: number;
  fontName: string;
  dir: 'ltr' | 'rtl';
}

export type LineRole = 'header' | 'heading' | 'body' | 'footnote' | 'footer';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisualLine {
  /** Zero-based index across all detected lines on the page. */
  index: number;
  /** Zero-based index among navigable lines, or -1 if skipped (header/footer). */
  navigableIndex: number;
  pageNumber: number;
  text: string;
  box: BoundingBox;
  baselineY: number;
  fontSize: number;
  role: LineRole;
  navigable: boolean;
  hasSuperscript: boolean;
  hasDropCap: boolean;
  fragmentCount: number;
}

export type ReliabilityReason =
  | 'ok'
  | 'blank'
  | 'scanned'
  | 'multi-column'
  | 'table'
  | 'rtl';

export interface PageReliability {
  reliable: boolean;
  reason: ReliabilityReason;
  message: string | null;
  suggestManualRuler: boolean;
}

export interface PageLayout {
  pageNumber: number;
  width: number;
  height: number;
  rotation: PageRotation;
  bodyFontSize: number;
  lines: VisualLine[];
  navigableLineIndices: number[];
  reliability: PageReliability;
}
