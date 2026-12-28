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
  hasVisualContent?: boolean;
}

export interface NormalizedFragment {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  baselineY: number;
  fontSize: number;
  fontName: string;
  dir: 'ltr' | 'rtl';
}

export type LineRole = 'header' | 'heading' | 'body' | 'footnote' | 'footer';
export type LineColumn = 'full' | 'left' | 'center' | 'right';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisualLine {
  index: number;
  navigableIndex: number;
  pageNumber: number;
  text: string;
  box: BoundingBox;
  baselineY: number;
  fontSize: number;
  role: LineRole;
  column: LineColumn;
  navigable: boolean;
  hasSuperscript: boolean;
  hasDropCap: boolean;
  /** True when a clear vertical paragraph break precedes this line. */
  startsParagraph: boolean;
  /** Shared identifier for contiguous code, equation, or caption blocks. */
  blockId?: string;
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
  columnCount: 1 | 2 | 3;
  /** Bounding box of all navigable content (used by Smart Auto-Crop Margins). */
  contentBounds: BoundingBox | null;
  lines: VisualLine[];
  navigableLineIndices: number[];
  reliability: PageReliability;
}

export interface OutlineNode {
  title: string;
  pageNumber: number | null;
  children: OutlineNode[];
}
