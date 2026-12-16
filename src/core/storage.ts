/**
 * Optional local persistence. Off unless the user opts in.
 *
 * IndexedDB is browser storage, not an encrypted vault. Exactly one selected
 * archive is persisted. Other archives in a multi-archive session remain in
 * memory unless the user explicitly selects one for persistence.
 */

const DB_NAME = "wxr-local";
const STORE = "archive";
const STATE_STORE = "state";
const KEY = "last-archive";

export interface StoredArchive {
  file: File;
  savedAt: string;
  archiveId: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(STATE_STORE)) db.createObjectStore(STATE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local storage"));
    request.onblocked = () => reject(new Error("Close other tabs using this app and try again."));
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

interface SaveOptions {
  expectedId: string | null;
  marks: unknown;
  review?: unknown;
  rememberSearches: boolean;
  history: string[];
}

function storedId(value: StoredArchive | undefined): string | null {
  return value ? value.archiveId ?? "legacy-single-archive" : null;
}

/** Compare and replace in a single transaction, including the associated state.
 * A quota error or stale confirmation leaves the previously saved copy intact. */
export async function saveArchive(file: File, archiveId = "legacy-single-archive", options?: SaveOptions): Promise<{ ok: boolean; error?: string }> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise((resolve) => {
      const tx = db!.transaction([STORE, STATE_STORE], "readwrite");
      const store = tx.objectStore(STORE);
      const previous = store.get(KEY);
      let conflict = false;
      previous.onsuccess = () => {
        if (options && storedId(previous.result) !== options.expectedId) {
          conflict = true;
          return;
        }
        store.put({ file, archiveId, savedAt: new Date().toISOString() }, KEY);
        if (options) {
          const data = tx.objectStore(STATE_STORE);
          data.put(true, "storage-mode");
          data.put(options.marks, "marks");
          data.put(options.review ?? {}, "review-v2");
          data.put(options.rememberSearches, "remember-searches");
          data.put(options.rememberSearches ? options.history : [], "search-history");
        }
      };
      tx.oncomplete = () => resolve(conflict
        ? { ok: false, error: "The saved copy changed. Check the saved file before replacing it." }
        : { ok: true });
      tx.onabort = () => resolve({ ok: false, error: tx.error?.name === "QuotaExceededError" ? "Browser storage quota exceeded" : tx.error?.message ?? "This browser could not store the file." });
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    db?.close();
  }
}

/** In-flight writes cannot recreate state after the owning copy has been removed. */
export async function saveRelatedState(archiveId: string, updates: Record<string, unknown>): Promise<boolean> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db!.transaction([STORE, STATE_STORE], "readwrite");
      let owned = false;
      const previous = tx.objectStore(STORE).get(KEY);
      previous.onsuccess = () => {
        if (storedId(previous.result) !== archiveId) return;
        owned = true;
        const store = tx.objectStore(STATE_STORE);
        for (const [key, value] of Object.entries(updates)) store.put(value, key);
      };
      tx.oncomplete = () => resolve(owned);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function loadArchive(): Promise<StoredArchive | null> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db!.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => {
        const value = request.result as { file?: File; savedAt?: string; archiveId?: string } | undefined;
        resolve(value?.file instanceof Blob && typeof value.savedAt === "string"
          ? { file: value.file as File, savedAt: value.savedAt, archiveId: value.archiveId ?? "legacy-single-archive" }
          : null);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read the stored archive"));
      tx.onerror = () => reject(tx.error ?? new Error("Could not read the stored archive"));
      tx.onabort = () => reject(tx.error ?? new Error("Reading the stored archive was aborted"));
    });
  } catch (err) {
    if (typeof indexedDB === "undefined") return null;
    throw err;
  } finally {
    db?.close();
  }
}

/** Remove the persisted record only when it belongs to the requested archive. */
export async function removeStoredArchive(archiveId: string): Promise<{ ok: boolean; removed: boolean; error?: string }> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise((resolve) => {
      const tx = db!.transaction([STORE, STATE_STORE], "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.get(KEY);
      let removed = false;
      request.onsuccess = () => {
        const value = request.result as { archiveId?: string } | undefined;
        if (value && (value.archiveId ?? "legacy-single-archive") === archiveId) {
          store.delete(KEY);
          tx.objectStore(STATE_STORE).clear();
          removed = true;
        }
      };
      request.onerror = () => {
        try { tx.abort(); } catch { /* transaction may already be inactive */ }
      };
      tx.oncomplete = () => resolve({ ok: true, removed });
      tx.onerror = () => resolve({ ok: false, removed: false, error: tx.error?.message ?? "Delete failed" });
      tx.onabort = () => resolve({ ok: false, removed: false, error: tx.error?.message ?? "Delete aborted" });
    });
  } catch (err) {
    return { ok: false, removed: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    db?.close();
  }
}

export async function clearStored(): Promise<void> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([STORE, STATE_STORE], "readwrite");
      tx.objectStore(STORE).clear();
      tx.objectStore(STATE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear local browser storage"));
      tx.onabort = () => reject(tx.error ?? new Error("Clearing local browser storage was aborted"));
    });
  } catch (err) {
    if (typeof indexedDB !== "undefined") throw err;
  } finally {
    db?.close();
  }
}

/** Small JSON values stored alongside the archive under the same opt-in rule. */
export async function saveState(key: string, value: unknown): Promise<boolean> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db!.transaction(STATE_STORE, "readwrite");
      tx.objectStore(STATE_STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

export async function loadState(key: string): Promise<unknown> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    return await new Promise<unknown>((resolve) => {
      const request = db!.transaction(STATE_STORE, "readonly").objectStore(STATE_STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  } finally {
    db?.close();
  }
}
