/* oxlint-disable unicorn/prefer-add-event-listener -- IndexedDB request/transaction handlers are single-assignment callbacks; keep the on* form */
import type { ConsultRecord } from "@/lib/contracts";

const DB_NAME = "parchiflow-records";
const STORE = "records";
const LIST_LIMIT = 20;

/** Opens the DB, or resolves null when IndexedDB is unavailable (SSR, private mode, blocked). */
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: "consultId" });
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

async function withStore<T>(
  mode: IDBTransactionMode,
  fallback: T,
  run: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await openDb();
  if (!db) return fallback;
  return new Promise<T>((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result as T);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        resolve(fallback);
      };
    } catch {
      db.close();
      resolve(fallback);
    }
  });
}

export async function saveRecord(rec: ConsultRecord): Promise<void> {
  await withStore<unknown>("readwrite", undefined, (s) => s.put(rec));
}

export async function getRecord(consultId: string): Promise<ConsultRecord | null> {
  const r = await withStore<ConsultRecord | undefined>("readonly", undefined, (s) =>
    s.get(consultId),
  );
  return r ?? null;
}

/** Latest 20 records, newest first. */
export async function listRecords(): Promise<ConsultRecord[]> {
  const all = await withStore<ConsultRecord[]>("readonly", [], (s) => s.getAll());
  return all.toSorted((a, b) => b.startedAt - a.startedAt).slice(0, LIST_LIMIT);
}
