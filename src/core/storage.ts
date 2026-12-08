/**
 * Optional local persistence. Off unless the user opts in.
 *
 * IndexedDB is browser storage, not an encrypted vault. Only the archive the
 * user selected is stored, and only so a reload can restore the session.
 */

const DB_NAME = "wxr-local";
const STORE = "archive";
const STATE_STORE = "state";
const KEY = "last-archive";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(STATE_STORE)) db.createObjectStore(STATE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local storage"));
  });
}

export async function storageAvailable(): Promise<boolean> {
  try {
    const db = await openDb();
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function saveArchive(file: File): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ file, savedAt: new Date().toISOString() }, KEY);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, error: tx.error?.message ?? "Write failed" });
      };
      tx.onabort = () => {
        db.close();
        resolve({ ok: false, error: tx.error?.name === "QuotaExceededError" ? "Browser storage quota exceeded" : "Write aborted" });
      };
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function loadArchive(): Promise<{ file: File; savedAt: string } | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => {
        db.close();
        const value = request.result as { file: File; savedAt: string } | undefined;
        resolve(value && value.file instanceof Blob ? { file: value.file as File, savedAt: value.savedAt } : null);
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearStored(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE, STATE_STORE], "readwrite");
      tx.objectStore(STORE).clear();
      tx.objectStore(STATE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
  } catch {
    /* nothing stored, nothing to clear */
  }
}

/**
 * Small JSON values (reader marks, search history) stored alongside the archive.
 * Same opt-in rule applies: callers only write when the user enabled persistence.
 * Browser storage is not encrypted.
 */
export async function saveState(key: string, value: unknown): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STATE_STORE, "readwrite");
      tx.objectStore(STATE_STORE).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function loadState(key: string): Promise<unknown> {
  try {
    const db = await openDb();
    return await new Promise<unknown>((resolve) => {
      const request = db.transaction(STATE_STORE, "readonly").objectStore(STATE_STORE).get(key);
      request.onsuccess = () => {
        db.close();
        resolve(request.result);
      };
      request.onerror = () => {
        db.close();
        resolve(undefined);
      };
    });
  } catch {
    return undefined;
  }
}
