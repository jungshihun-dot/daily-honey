// 기기 안 저장소(IndexedDB). 글(entries)과 사진·영상(media)을 보관한다.
const DB_NAME = 'daily-honey';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('entries')) {
        const s = db.createObjectStore('entries', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// ---- 글 ----
export async function allEntries({ includeDeleted = false } = {}) {
  const list = await tx('entries', 'readonly', (s) => reqP(s.getAll()));
  return (list || []).filter((e) => includeDeleted || !e.deleted);
}

export function getEntry(id) {
  return tx('entries', 'readonly', (s) => reqP(s.get(id)));
}

export function putEntry(entry) {
  return tx('entries', 'readwrite', (s) => reqP(s.put(entry)));
}

// ---- 사진·영상 ----
export function getMedia(id) {
  return tx('media', 'readonly', (s) => reqP(s.get(id)));
}

export function allMedia() {
  return tx('media', 'readonly', (s) => reqP(s.getAll()));
}

export function putMedia(m) {
  return tx('media', 'readwrite', (s) => reqP(s.put(m)));
}

export function deleteMediaRecord(id) {
  return tx('media', 'readwrite', (s) => reqP(s.delete(id)));
}
