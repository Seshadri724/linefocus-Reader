import type { RecentBookMeta } from '../types/reader.ts';

const RECENT_META_KEY = 'linefocus-recent-books-v1';
const MAX_CACHED_BOOKS = 6;
const MAX_CACHED_FILE_BYTES = 40 * 1024 * 1024; // 40 MB per cached local book

function safeFileKey(fingerprint: string): string {
  return fingerprint.replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf';
}

async function getOpfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.getDirectory !== 'function'
    ) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle('linefocus-books', { create: true });
  } catch {
    return null;
  }
}

export function listRecentBooks(): RecentBookMeta[] {
  try {
    const raw = localStorage.getItem(RECENT_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentBookMeta[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CACHED_BOOKS)
      : [];
  } catch {
    return [];
  }
}

/**
 * Saves an opened PDF locally inside the browser's Origin Private File System
 * (OPFS) so refreshing the tab lets the user resume in 1 click without
 * re-picking the file from disk. Still 100% local and wiped by Clear Data.
 */
export async function saveRecentBook(
  meta: RecentBookMeta,
  bytes: Uint8Array,
): Promise<void> {
  if (bytes.byteLength > MAX_CACHED_FILE_BYTES) return;
  const dir = await getOpfsDir();
  if (!dir) return;

  try {
    const fileHandle = await dir.getFileHandle(safeFileKey(meta.fingerprint), {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(bytes as unknown as BufferSource);
    await writable.close();

    const existing = listRecentBooks().filter(
      (b) => b.fingerprint !== meta.fingerprint,
    );
    const updated = [meta, ...existing].slice(0, MAX_CACHED_BOOKS);
    localStorage.setItem(RECENT_META_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota / private-mode failures gracefully
  }
}

export async function loadRecentBookFile(
  meta: RecentBookMeta,
): Promise<File | null> {
  const dir = await getOpfsDir();
  if (!dir) return null;

  try {
    const handle = await dir.getFileHandle(safeFileKey(meta.fingerprint));
    const file = await handle.getFile();
    return new File([file], meta.fileName, { type: 'application/pdf' });
  } catch {
    return null;
  }
}

export async function clearAllRecentBooks(): Promise<void> {
  try {
    const entries = listRecentBooks();
    localStorage.removeItem(RECENT_META_KEY);
    const dir = await getOpfsDir();
    if (!dir) return;
    for (const entry of entries) {
      await dir.removeEntry(safeFileKey(entry.fingerprint)).catch(() => undefined);
    }
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('linefocus-books', { recursive: true }).catch(() => undefined);
  } catch {
    // Ignore if OPFS unavailable
  }
}
