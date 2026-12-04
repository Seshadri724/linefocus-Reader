import type { DocumentReadingState, GlobalSettings } from '../types/reader.ts';

const DB_NAME = 'linefocus-reader-db';
const DB_VERSION = 1;
const STORE_DOCUMENTS = 'documents';
const STORE_SETTINGS = 'settings';
const GLOBAL_SETTINGS_KEY = 'global';

export interface StorageBackend {
  readonly isPersistent: boolean;
  getGlobalSettings(): Promise<GlobalSettings | null>;
  saveGlobalSettings(settings: GlobalSettings): Promise<void>;
  getDocumentState(fingerprint: string): Promise<DocumentReadingState | null>;
  saveDocumentState(state: DocumentReadingState): Promise<void>;
  deleteAllData(): Promise<void>;
}

/**
 * In-memory fallback used transparently when IndexedDB is blocked
 * (e.g., Firefox Private Browsing or strict enterprise storage policies).
 */
export class MemoryStorageBackend implements StorageBackend {
  readonly isPersistent = false;
  private globalSettings: GlobalSettings | null = null;
  private readonly docs = new Map<string, DocumentReadingState>();

  async getGlobalSettings(): Promise<GlobalSettings | null> {
    return this.globalSettings ? { ...this.globalSettings } : null;
  }

  async saveGlobalSettings(settings: GlobalSettings): Promise<void> {
    this.globalSettings = { ...settings };
  }

  async getDocumentState(
    fingerprint: string,
  ): Promise<DocumentReadingState | null> {
    const state = this.docs.get(fingerprint);
    return state ? { ...state } : null;
  }

  async saveDocumentState(state: DocumentReadingState): Promise<void> {
    this.docs.set(state.fingerprint, { ...state });
  }

  async deleteAllData(): Promise<void> {
    this.globalSettings = null;
    this.docs.clear();
  }
}

class IndexedDbStorageBackend implements StorageBackend {
  readonly isPersistent = true;
  private db: IDBDatabase | null;

  constructor(db: IDBDatabase) {
    this.db = db;
  }

  private ensureDb(): IDBDatabase {
    if (!this.db) {
      throw new Error('IndexedDB connection is closed');
    }
    return this.db;
  }

  async getGlobalSettings(): Promise<GlobalSettings | null> {
    const db = this.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get(GLOBAL_SETTINGS_KEY);
      req.onsuccess = () =>
        resolve((req.result as GlobalSettings | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async saveGlobalSettings(settings: GlobalSettings): Promise<void> {
    const db = this.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      tx.objectStore(STORE_SETTINGS).put(settings, GLOBAL_SETTINGS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getDocumentState(
    fingerprint: string,
  ): Promise<DocumentReadingState | null> {
    const db = this.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
      const req = tx.objectStore(STORE_DOCUMENTS).get(fingerprint);
      req.onsuccess = () =>
        resolve((req.result as DocumentReadingState | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async saveDocumentState(state: DocumentReadingState): Promise<void> {
    const db = this.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).put(state);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteAllData(): Promise<void> {
    if (this.db) {
      const db = this.db;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [STORE_DOCUMENTS, STORE_SETTINGS],
          'readwrite',
        );
        tx.objectStore(STORE_DOCUMENTS).clear();
        tx.objectStore(STORE_SETTINGS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  }
}

export async function openStorageBackend(): Promise<{
  backend: StorageBackend;
  warning: string | null;
}> {
  if (typeof indexedDB === 'undefined') {
    return {
      backend: new MemoryStorageBackend(),
      warning:
        'Local storage is unavailable in this browser context. Reading position will only be kept for this session.',
    };
  }

  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_DOCUMENTS)) {
          database.createObjectStore(STORE_DOCUMENTS, {
            keyPath: 'fingerprint',
          });
        }
        if (!database.objectStoreNames.contains(STORE_SETTINGS)) {
          database.createObjectStore(STORE_SETTINGS);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error('IndexedDB open blocked by another tab'));
    });

    return {
      backend: new IndexedDbStorageBackend(db),
      warning: null,
    };
  } catch {
    return {
      backend: new MemoryStorageBackend(),
      warning:
        'Local storage could not be opened (for example, private browsing mode). Settings and position will not persist after closing this tab.',
    };
  }
}
