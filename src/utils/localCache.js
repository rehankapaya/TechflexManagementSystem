/**
 * Lightweight IndexedDB Stale-While-Revalidate cache for Firebase RTDB nodes.
 * Handles multi-megabyte JSON snapshots asynchronously in ~10-30ms without
 * hitting localStorage's synchronous 5MB quota limit.
 */

const DB_NAME = 'techflex_rtdb_cache_v1';
const STORE_NAME = 'nodes';
const DB_VERSION = 1;

let dbPromise = null;

const openCacheDB = () => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
};

export const getCachedNode = async (key) => {
  try {
    const db = await openCacheDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
};

export const setCachedNode = async (key, data) => {
  try {
    const db = await openCacheDB();
    if (!db) return;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(data, key);
  } catch {
    // Ignore quota or serialization errors silently
  }
};

export const clearAllCachedNodes = async () => {
  try {
    const db = await openCacheDB();
    if (!db) return;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
  } catch {
    // Ignore
  }
};
