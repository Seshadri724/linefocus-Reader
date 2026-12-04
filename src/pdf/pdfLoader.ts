import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type {
  PageGeometryInput,
  PageRotation,
  RawTextItem,
} from '../types/layout.ts';
import type { ReaderError } from '../types/reader.ts';

// Local bundled module worker — zero third-party network requests
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const MAX_RECOMMENDED_BYTES = 150 * 1024 * 1024; // 150 MB safety cap

export interface LoadedPdf {
  doc: PDFDocumentProxy;
  pageCount: number;
  bytes: Uint8Array;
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

/**
 * Loads an untrusted PDF completely locally with scripting and eval disabled.
 */
export async function loadLocalPdf(file: File): Promise<LoadedPdf> {
  if (
    file.type &&
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    const err: ReaderError = {
      code: 'invalid-type',
      title: 'Unsupported file type',
      message: 'Please choose a PDF file (.pdf).',
      canOfferManualRuler: false,
    };
    throw err;
  }

  if (file.size === 0) {
    const err: ReaderError = {
      code: 'empty',
      title: 'Empty file',
      message: 'The selected file is 0 bytes and contains no pages.',
      canOfferManualRuler: false,
    };
    throw err;
  }

  if (file.size > MAX_RECOMMENDED_BYTES) {
    const err: ReaderError = {
      code: 'too-large',
      title: 'PDF exceeds local memory safety limit',
      message:
        'Files larger than 150 MB may exhaust desktop browser memory. Split the PDF into smaller volumes to read smoothly.',
      canOfferManualRuler: false,
    };
    throw err;
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes,
      // Security hardening: treat every PDF as untrusted
      isEvalSupported: false,
      enableScripting: false,
      useSystemFonts: false,
      disableAutoFetch: true,
      disableStream: false,
    });

    const doc = await loadingTask.promise;
    if (doc.numPages === 0) {
      await doc.destroy();
      const err: ReaderError = {
        code: 'empty',
        title: 'No pages found',
        message: 'This PDF contains zero pages.',
        canOfferManualRuler: false,
      };
      throw err;
    }

    return { doc, pageCount: doc.numPages, bytes };
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err) {
      throw err;
    }
    throw classifyPdfError(err);
  }
}

/**
 * Extracts upright geometry input for our pure-TS line detector from a PDFPageProxy.
 */
export async function extractPageGeometry(
  page: PDFPageProxy,
  pageNumber: number,
): Promise<PageGeometryInput> {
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

  // Only inspect operator list when text is absent, to distinguish scanned vs blank pages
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
