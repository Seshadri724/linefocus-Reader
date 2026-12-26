import type { PDFPageProxy } from 'pdfjs-dist';
import type { PageGeometryInput, PageRotation, RawTextItem } from '../types/layout.ts';

const OCR_CACHE_DIR = 'linefocus-ocr-cache';

function cacheFileName(fingerprint: string, pageNumber: number): string {
  return `${fingerprint.replace(/[^a-zA-Z0-9_-]/g, '_')}_p${pageNumber}.json`;
}

async function getOcrCacheDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OCR_CACHE_DIR, { create: true });
  } catch {
    return null;
  }
}

export async function loadCachedOcrGeometry(
  fingerprint: string,
  pageNumber: number,
): Promise<PageGeometryInput | null> {
  const dir = await getOcrCacheDir();
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(cacheFileName(fingerprint, pageNumber));
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as PageGeometryInput;
  } catch {
    return null;
  }
}

async function saveCachedOcrGeometry(
  fingerprint: string,
  pageNumber: number,
  geometry: PageGeometryInput,
): Promise<void> {
  const dir = await getOcrCacheDir();
  if (!dir) return;
  try {
    const handle = await dir.getFileHandle(cacheFileName(fingerprint, pageNumber), {
      create: true,
    });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(geometry));
    await writable.close();
  } catch {
    // Ignore cache write errors gracefully
  }
}

/**
 * Opt-in, lazy-loaded local WASM OCR using tesseract.js.
 * Only imported dynamically when the user clicks "Run Local OCR" on a scanned
 * page so zero OCR code is bundled into the initial app payload.
 */
export async function runLocalPageOcr(
  page: PDFPageProxy,
  pageNumber: number,
  fingerprint: string,
  onProgress?: (percent: number) => void,
): Promise<PageGeometryInput> {
  const cached = await loadCachedOcrGeometry(fingerprint, pageNumber);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  const baseViewport = page.getViewport({ scale: 1 });
  const ocrScale = 2.0;
  const renderViewport = page.getViewport({ scale: ocrScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for local OCR.');
  }

  await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;

  // Dynamic import keeps tesseract.js completely out of the initial JS bundle
  const tesseract = await import('tesseract.js');
  const worker = await tesseract.createWorker('eng', undefined, {
    logger: (msg: { status?: string; progress?: number }) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(canvas);
    const items: RawTextItem[] = [];
    const pageH = baseViewport.height;

    const blocks = result.data.blocks ?? [];
    for (const block of blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          const text = (line.text ?? '').trim();
          if (!text) continue;
          const x0 = line.bbox.x0 / ocrScale;
          const y0 = line.bbox.y0 / ocrScale;
          const x1 = line.bbox.x1 / ocrScale;
          const y1 = line.bbox.y1 / ocrScale;
          const h = Math.max(8, y1 - y0);
          const w = Math.max(4, x1 - x0);
          const pdfBaselineY = pageH - (y0 + h * 0.82);

          items.push({
            str: text,
            dir: 'ltr',
            width: w,
            height: h,
            transform: [h * 0.85, 0, 0, h * 0.85, x0, pdfBaselineY],
            fontName: 'OCR-Sans',
            hasEOL: true,
          });
        }
      }
    }

    const rawRotation = ((page.rotate % 360) + 360) % 360;
    const rotation: PageRotation =
      rawRotation === 90 || rawRotation === 180 || rawRotation === 270
        ? rawRotation
        : 0;

    const geometry: PageGeometryInput = {
      pageNumber,
      width: baseViewport.width,
      height: baseViewport.height,
      rotation,
      items,
      hasVisualContent: true,
    };

    await saveCachedOcrGeometry(fingerprint, pageNumber, geometry);
    onProgress?.(100);
    return geometry;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await worker.terminate();
  }
}
