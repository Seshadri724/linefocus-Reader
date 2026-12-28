import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist';
import type {
  PageGeometryInput,
  PageRotation,
  OutlineNode,
  RawTextItem,
} from '../types/layout.ts';
import type { ReaderError } from '../types/reader.ts';

type PdfJsModule = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      return mod;
    });
  }
  return pdfjsPromise;
}

const MAX_RECOMMENDED_BYTES = 150 * 1024 * 1024;

export interface LoadedPdf {
  doc: PDFDocumentProxy;
  loadingTask: PDFDocumentLoadingTask;
  pageCount: number;
  bytes: Uint8Array;
}

/**
 * Safely tears down a PDF.js v6 document via its loadingTask.destroy().
 * (PDFDocumentProxy.destroy() was removed in PDF.js 6.)
 */
export async function destroyLoadedPdf(
  loadingTask: PDFDocumentLoadingTask | null,
  doc: PDFDocumentProxy | null,
): Promise<void> {
  try {
    if (doc) {
      await doc.cleanup(false);
    }
  } catch {
    // Ignore cleanup errors on already-torn-down documents
  }
  try {
    if (loadingTask) {
      await loadingTask.destroy();
    }
  } catch {
    // Ignore destroy errors if task was already destroyed
  }
}

export function classifyPdfError(err: unknown): ReaderError {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name: unknown }).name)
      : '';
  const message =
    err instanceof Error ? err.message : String(err ?? 'Unknown PDF error');

  if (name === 'PasswordException' || /password/i.test(message)) {
    return {
      code: 'encrypted',
      title: 'Encrypted PDF',
      message:
        'This PDF is password-protected or encrypted. Unlock it locally before opening in LineFocus.',
      canOfferManualRuler: false,
    };
  }

  if (
    name === 'InvalidPDFException' ||
    name === 'FormatError' ||
    /invalid pdf|corrupt|missing pdf/i.test(message)
  ) {
    return {
      code: 'corrupt',
      title: 'Unable to read PDF',
      message:
        'This file appears damaged or is not a valid PDF document. Try re-exporting it from its source.',
      canOfferManualRuler: false,
    };
  }

  return {
    code: 'load-failed',
    title: 'Could not open document',
    message: `The document could not be loaded locally (${message}).`,
    canOfferManualRuler: false,
  };
}

export async function loadLocalPdf(file: File): Promise<LoadedPdf> {
  if (
    file.type &&
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw {
      code: 'invalid-type',
      title: 'Unsupported file type',
      message: 'Please choose a PDF file (.pdf).',
      canOfferManualRuler: false,
    } satisfies ReaderError;
  }

  if (file.size === 0) {
    throw {
      code: 'empty',
      title: 'Empty file',
      message: 'The selected file is 0 bytes and contains no pages.',
      canOfferManualRuler: false,
    } satisfies ReaderError;
  }

  if (file.size > MAX_RECOMMENDED_BYTES) {
    throw {
      code: 'too-large',
      title: 'PDF exceeds local memory safety limit',
      message:
        'Files larger than 150 MB may exhaust desktop browser memory. Split the PDF into smaller volumes to read smoothly.',
      canOfferManualRuler: false,
    } satisfies ReaderError;
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const pdfjsLib = await getPdfJs();

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes,
      standardFontDataUrl: `${import.meta.env.BASE_URL}standard_fonts/`,
      useSystemFonts: false,
      disableAutoFetch: true,
      disableStream: false,
    });

    const doc = await loadingTask.promise;
    if (doc.numPages === 0) {
      await destroyLoadedPdf(loadingTask, doc);
      throw {
        code: 'empty',
        title: 'No pages found',
        message: 'This PDF contains zero pages.',
        canOfferManualRuler: false,
      } satisfies ReaderError;
    }

    return { doc, loadingTask, pageCount: doc.numPages, bytes };
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err) {
      throw err;
    }
    throw classifyPdfError(err);
  }
}

export async function extractPageGeometry(
  page: PDFPageProxy,
  pageNumber: number,
): Promise<PageGeometryInput> {
  const pdfjsLib = await getPdfJs();
  const unrotatedViewport = page.getViewport({ scale: 1, rotation: 0 });
  const rawRotation = ((page.rotate % 360) + 360) % 360;
  const rotation: PageRotation =
    rawRotation === 90 || rawRotation === 180 || rawRotation === 270
      ? rawRotation
      : 0;

  const textContent = await page.getTextContent({
    includeMarkedContent: false,
  });

  const items: RawTextItem[] = [];
  for (const raw of textContent.items) {
    if (!('str' in raw)) continue;
    const t = raw.transform as [number, number, number, number, number, number];
    items.push({
      str: raw.str,
      dir: raw.dir,
      width: raw.width,
      height: raw.height,
      transform: t,
      fontName: raw.fontName,
      hasEOL: raw.hasEOL,
    });
  }

  let hasVisualContent = items.length > 0;
  if (items.length === 0) {
    try {
      const opList = await page.getOperatorList();
      const visualOps = new Set<number>([
        pdfjsLib.OPS.paintImageXObject,
        pdfjsLib.OPS.paintInlineImageXObject,
        pdfjsLib.OPS.paintImageMaskXObject,
        pdfjsLib.OPS.stroke,
        pdfjsLib.OPS.fill,
        pdfjsLib.OPS.eoFill,
      ]);
      hasVisualContent = opList.fnArray.some((op) => visualOps.has(op));
    } catch {
      hasVisualContent = false;
    }
  }

  return {
    pageNumber,
    width: unrotatedViewport.width,
    height: unrotatedViewport.height,
    rotation,
    items,
    hasVisualContent,
  };
}

/**
 * Extracts the PDF Table of Contents / Outline bookmarks (if present) and
 * resolves destination references to 1-based page numbers.
 */
export async function extractDocumentOutline(
  doc: PDFDocumentProxy,
): Promise<OutlineNode[]> {
  try {
    const rawOutline = await doc.getOutline();
    if (!rawOutline || rawOutline.length === 0) return [];

    const resolvePage = async (dest: string | unknown[] | null): Promise<number | null> => {
      if (!dest) return null;
      try {
        const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
        if (!Array.isArray(explicit) || !explicit[0]) return null;
        const ref = explicit[0];
        if (typeof ref === 'number') return ref + 1;
        const pageIndex = await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
        return pageIndex + 1;
      } catch {
        return null;
      }
    };

    const convert = async (
      items: NonNullable<Awaited<ReturnType<PDFDocumentProxy['getOutline']>>>,
    ): Promise<OutlineNode[]> => {
      const out: OutlineNode[] = [];
      for (const item of items) {
        const pageNumber = await resolvePage(item.dest);
        const children = item.items && item.items.length > 0 ? await convert(item.items) : [];
        out.push({
          title: item.title || 'Untitled section',
          pageNumber,
          children,
        });
      }
      return out;
    };

    return await convert(rawOutline);
  } catch {
    return [];
  }
}
