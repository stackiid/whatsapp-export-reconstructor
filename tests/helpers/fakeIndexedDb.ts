/**
 * Minimal in-memory IndexedDB double for testing src/core/storage.ts in Node.
 * It supports exactly what that module uses: open with upgrade, object stores,
 * transactions over one or several stores, put/get/delete/clear, and simulated write failure.
 * It is NOT a conformance implementation; real-browser behavior stays unverified.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface FakeIdb {
  stores: () => Record<string, Record<string, unknown>>;
  failWrites: (name: string | null) => void;
  uninstall: () => void;
}

export function installFakeIndexedDb(): FakeIdb {
  const g: any = globalThis;
  const previous = g.indexedDB;
  const dbs = new Map<string, { version: number; stores: Map<string, Map<string, unknown>> }>();
  let failWith: string | null = null;

  const makeDb = (rec: { stores: Map<string, Map<string, unknown>> }) => ({
    objectStoreNames: { contains: (n: string) => rec.stores.has(n) },
    createObjectStore: (n: string) => {
      rec.stores.set(n, new Map());
    },
    close: () => {},
    transaction: (names: string | string[], mode: string) => {
      const list = Array.isArray(names) ? names : [names];
      for (const n of list) if (!rec.stores.has(n)) throw new Error(`NotFoundError: ${n}`);
      const tx: any = { error: null };
      const writes: (() => void)[] = [];
      tx.objectStore = (n: string) => {
        if (!list.includes(n)) throw new Error(`NotFoundError: ${n}`);
        const store = rec.stores.get(n)!;
        return {
          put: (value: unknown, key: string) => {
            if (mode !== "readwrite") throw new Error("ReadOnlyError");
            writes.push(() => store.set(key, value));
          },
          delete: (key: string) => {
            if (mode !== "readwrite") throw new Error("ReadOnlyError");
            writes.push(() => store.delete(key));
          },
          clear: () => {
            if (mode !== "readwrite") throw new Error("ReadOnlyError");
            writes.push(() => store.clear());
          },
          get: (key: string) => {
            const req: any = { result: undefined, error: null };
            // A success handler may enqueue a write before this transaction commits.
            queueMicrotask(() => {
              req.result = store.get(key);
              req.onsuccess?.();
            });
            return req;
          },
        };
      };
      setTimeout(() => {
        if (mode === "readwrite" && failWith) {
          tx.error = { name: failWith, message: failWith };
          tx.onabort?.();
          return;
        }
        for (const w of writes) w();
        tx.oncomplete?.();
      }, 1);
      return tx;
    },
  });

  g.indexedDB = {
    open: (name: string, version: number) => {
      const req: any = { result: null, error: null };
      setTimeout(() => {
        let rec = dbs.get(name);
        let upgrade = false;
        if (!rec) {
          rec = { version, stores: new Map() };
          dbs.set(name, rec);
          upgrade = true;
        } else if (rec.version < version) {
          rec.version = version;
          upgrade = true;
        }
        req.result = makeDb(rec);
        if (upgrade) req.onupgradeneeded?.();
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };

  return {
    stores: () => {
      const out: Record<string, Record<string, unknown>> = {};
      for (const rec of dbs.values()) for (const [n, s] of rec.stores) out[n] = Object.fromEntries(s);
      return out;
    },
    failWrites: (name) => {
      failWith = name;
    },
    uninstall: () => {
      if (previous === undefined) delete g.indexedDB;
      else g.indexedDB = previous;
    },
  };
}
