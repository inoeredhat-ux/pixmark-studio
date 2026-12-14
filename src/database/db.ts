/**
 * Tiny promise wrapper around IndexedDB (no dependency).
 *
 * Stores:
 *  - settings       key/value (app settings, UI preferences)
 *  - presets        keyPath id
 *  - assets         keyPath id   (logo images used by watermark presets)
 *  - recents        keyPath id   (recent project metadata)
 *  - exports        keyPath id   (recent export history, metadata only)
 *  - projectImages  key/value    (original images, ONLY if the user opted in)
 *  - handles        key/value    (File System Access directory handles)
 */
export const DB_NAME = 'pixmark-studio';
export const DB_VERSION = 1;

export type StoreName = 'settings' | 'presets' | 'assets' | 'recents' | 'exports' | 'projectImages' | 'handles';

const KEYPATH_STORES: StoreName[] = ['presets', 'assets', 'recents', 'exports'];
const KV_STORES: StoreName[] = ['settings', 'projectImages', 'handles'];

let dbPromise: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      for (const s of KEYPATH_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      for (const s of KV_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('Database upgrade blocked by another open tab.'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

/** Close the connection (used by tests and before deleting the database). */
export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  try {
    (await dbPromise).close();
  } catch {
    /* ignore */
  }
  dbPromise = null;
}

async function store(name: StoreName, mode: IDBTransactionMode) {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export async function idbGet<T>(name: StoreName, key: IDBValidKey): Promise<T | undefined> {
  return req((await store(name, 'readonly')).get(key)) as Promise<T | undefined>;
}

export async function idbGetAll<T>(name: StoreName): Promise<T[]> {
  return req((await store(name, 'readonly')).getAll()) as Promise<T[]>;
}

export async function idbPut<T>(name: StoreName, value: T, key?: IDBValidKey): Promise<void> {
  const s = await store(name, 'readwrite');
  await req(key === undefined ? s.put(value) : s.put(value, key));
}

export async function idbDelete(name: StoreName, key: IDBValidKey): Promise<void> {
  await req((await store(name, 'readwrite')).delete(key));
}

export async function idbClear(name: StoreName): Promise<void> {
  await req((await store(name, 'readwrite')).clear());
}

export async function idbKeys(name: StoreName): Promise<IDBValidKey[]> {
  return req((await store(name, 'readonly')).getAllKeys());
}
