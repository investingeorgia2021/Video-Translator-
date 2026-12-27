// Lightweight browser persistence for Audio Studio sessions:
// - localStorage stores lightweight JSON metadata (draft, settings, jobId, last job snapshot)
// - IndexedDB caches generated audio blobs so playback/download survive tab switches, refreshes, or server restarts

const DB_NAME = 'dubsync_audio_cache_v1';
const STORE_NAME = 'blobs';
const MAX_CACHED_BLOB_BYTES = 45 * 1024 * 1024; // 45 MiB safety cap per blob

export function saveSessionState<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function loadSessionState<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearSessionState(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCachedAudioBlob(key: string, blob: Blob): Promise<boolean> {
  if (!blob || blob.size <= 0 || blob.size > MAX_CACHED_BLOB_BYTES) return false;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ blob, updatedAt: Date.now() }, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getCachedAudioBlob(key: string): Promise<Blob | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as { blob?: Blob } | undefined;
        db.close();
        resolve(record?.blob instanceof Blob ? record.blob : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteCachedAudioBlobsByPrefix(prefix: string): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function sanitizeDownloadFilename(rawTitle: string, fallback: string, ext: string): string {
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  const cleaned = String(rawTitle || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 64);
  return `${cleaned || fallback}${cleanExt}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep URL alive long enough for mobile & iframe browsers to finish streaming to disk
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function deleteCachedAudioBlob(key: string): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export interface AudioHistoryEntry {
  id: string;
  jobId: string;
  source: 'text_json' | 'audio_dub';
  title: string;
  snippet: string;
  voiceLabel: string;
  engineLabel: string;
  targetLang: string;
  segmentCount: number;
  durationSec: number;
  hasMp3: boolean;
  hasMixMp3: boolean;
  hasWav: boolean;
  hasMixWav: boolean;
  cachePrefix: string;
  createdAtMs: number;
  /** Optional raw script draft so user can restore directly into the editor */
  rawDraft?: string;
  inputFormat?: 'auto' | 'plain_text' | 'json';
}

const HISTORY_STORAGE_KEY = 'dubsync_generation_history_v1';
const MAX_HISTORY_ITEMS = 30;

export function loadAudioHistory(): AudioHistoryEntry[] {
  const raw = loadSessionState<AudioHistoryEntry[]>(HISTORY_STORAGE_KEY);
  return Array.isArray(raw) ? raw.slice(0, MAX_HISTORY_ITEMS) : [];
}

export function saveAudioHistory(items: AudioHistoryEntry[]): void {
  saveSessionState(HISTORY_STORAGE_KEY, items.slice(0, MAX_HISTORY_ITEMS));
}

