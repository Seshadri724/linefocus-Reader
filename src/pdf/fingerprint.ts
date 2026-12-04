import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Computes a stable local document fingerprint for per-document persistence.
 * Prefers PDF.js's built-in document fingerprint; falls back to SHA-256 of
 * file size + head/tail 64 KB chunks so large PDFs hash in < 2 ms.
 */
export async function computeDocumentFingerprint(
  doc: PDFDocumentProxy,
  bytes: Uint8Array,
): Promise<string> {
  const builtIn = doc.fingerprints?.[0];
  if (builtIn && builtIn.trim().length > 0) {
    return `pdfjs:${builtIn}`;
  }

  const chunkSize = 65_536;
  const head = bytes.subarray(0, Math.min(chunkSize, bytes.length));
  const tailStart = Math.max(head.length, bytes.length - chunkSize);
  const tail = bytes.subarray(tailStart);

  const sample = new Uint8Array(8 + head.length + tail.length);
  const view = new DataView(sample.buffer);
  view.setUint32(0, bytes.length >>> 0, false);
  view.setUint32(4, doc.numPages >>> 0, false);
  sample.set(head, 8);
  sample.set(tail, 8 + head.length);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', sample);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${hex}`;
  }

  // Deterministic FNV-1a fallback for non-secure test environments
  let hash = 2166136261;
  for (let i = 0; i < sample.length; i++) {
    hash ^= sample[i]!;
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a:${(hash >>> 0).toString(16)}`;
}
