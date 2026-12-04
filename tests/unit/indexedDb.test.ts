import { describe, expect, it } from 'vitest';
import { MemoryStorageBackend } from '../../src/storage/indexedDb.ts';
import { DEFAULT_GLOBAL_SETTINGS } from '../../src/types/reader.ts';

describe('MemoryStorageBackend fallback', () => {
  it('saves, loads, and wipes per-document state and global settings', async () => {
    const store = new MemoryStorageBackend();
    expect(store.isPersistent).toBe(false);

    await store.saveGlobalSettings({
      ...DEFAULT_GLOBAL_SETTINGS,
      theme: 'sepia',
      dimmingStrength: 0.75,
    });
    const settings = await store.getGlobalSettings();
    expect(settings?.theme).toBe('sepia');
    expect(settings?.dimmingStrength).toBe(0.75);

    await store.saveDocumentState({
      fingerprint: 'pdfjs:abc123',
      fileName: 'book.pdf',
      pageNumber: 4,
      lineIndex: 7,
      zoom: 1.4,
      focusEnabled: true,
      manualRulerEnabled: false,
      manualRulerY: 0.42,
      manualRulerHeight: 44,
      updatedAt: Date.now(),
    });

    const doc = await store.getDocumentState('pdfjs:abc123');
    expect(doc?.pageNumber).toBe(4);
    expect(doc?.lineIndex).toBe(7);

    await store.deleteAllData();
    expect(await store.getGlobalSettings()).toBeNull();
    expect(await store.getDocumentState('pdfjs:abc123')).toBeNull();
  });
});
