import {
  DEFAULT_GLOBAL_SETTINGS,
  type DocumentReadingState,
  type GlobalSettings,
} from '../types/reader.ts';
import {
  MemoryStorageBackend,
  openStorageBackend,
  type StorageBackend,
} from './indexedDb.ts';

export class ReaderPersistence {
  private backend: StorageBackend = new MemoryStorageBackend();
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  public storageWarning: string | null = null;

  async init(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = openStorageBackend()
        .then(({ backend, warning }) => {
          this.backend = backend;
          this.storageWarning = warning;
          this.initialized = true;
        })
        .finally(() => {
          this.initPromise = null;
        });
    }
    await this.initPromise;
  }

  async loadGlobalSettings(): Promise<GlobalSettings> {
    await this.init();
    try {
      const saved = await this.backend.getGlobalSettings();
      return saved ? { ...DEFAULT_GLOBAL_SETTINGS, ...saved } : { ...DEFAULT_GLOBAL_SETTINGS };
    } catch {
      return { ...DEFAULT_GLOBAL_SETTINGS };
    }
  }

  async saveGlobalSettings(settings: GlobalSettings): Promise<void> {
    await this.init();
    try {
      await this.backend.saveGlobalSettings(settings);
    } catch {
      this.storageWarning =
        'Unable to write settings to local storage (quota exceeded or blocked).';
    }
  }

  async loadDocumentState(
    fingerprint: string,
  ): Promise<DocumentReadingState | null> {
    await this.init();
    try {
      return await this.backend.getDocumentState(fingerprint);
    } catch {
      return null;
    }
  }

  async saveDocumentState(state: DocumentReadingState): Promise<void> {
    await this.init();
    try {
      await this.backend.saveDocumentState(state);
    } catch {
      this.storageWarning =
        'Unable to save reading position to local storage.';
    }
  }

  async deleteAllData(): Promise<void> {
    await this.init();
    await this.backend.deleteAllData();
  }
}

export const readerPersistence = new ReaderPersistence();
