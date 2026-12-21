/**
 * Antrean transaksi offline (PWA) di IndexedDB perangkat.
 * Quick-add saat offline/gagal jaringan disimpan di sini dengan
 * clientId idempoten, lalu dikirim ulang saat online. Server menolak
 * dobel lewat indeks unik (user_id, client_id), jadi kirim ulang aman.
 */

export type QueuedTransaction = {
  clientId: string;
  payload: Record<string, unknown>;
  queuedAt: number;
  /** Pesan error server terakhir (4xx); kosong = menunggu jaringan. */
  lastError: string | null;
};

const DB_NAME = "duitku-offline";
const STORE = "queued-transactions";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: "clientId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function newClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `offline-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function enqueueTransaction(
  payload: Record<string, unknown>
): Promise<QueuedTransaction> {
  const clientId =
    typeof payload.clientId === "string" && payload.clientId
      ? payload.clientId
      : newClientId();
  const item: QueuedTransaction = {
    clientId,
    payload: { ...payload, clientId },
    queuedAt: Date.now(),
    lastError: null,
  };
  await withStore("readwrite", (store) => store.put(item));
  return item;
}

export async function listQueuedTransactions(): Promise<QueuedTransaction[]> {
  try {
    const items = await withStore<QueuedTransaction[]>("readonly", (store) =>
      store.getAll()
    );
    return items.sort((a, b) => a.queuedAt - b.queuedAt);
  } catch {
    return [];
  }
}

export async function removeQueuedTransaction(clientId: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(clientId));
}

async function updateQueuedError(
  item: QueuedTransaction,
  lastError: string
): Promise<void> {
  await withStore("readwrite", (store) => store.put({ ...item, lastError }));
}

export type SyncResult = { sent: number; failed: number; remaining: number };

/**
 * Kirim semua antrean ke server. Berhenti pada kegagalan jaringan
 * (sisanya tetap antre); error 4xx ditandai pada item agar pengguna
 * bisa membuangnya, item berikutnya tetap dicoba.
 */
export async function syncQueuedTransactions(): Promise<SyncResult> {
  const items = await listQueuedTransactions();
  let sent = 0;
  let failed = 0;
  for (const item of items) {
    let res: Response;
    try {
      res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });
    } catch {
      break; // masih offline
    }
    if (res.ok) {
      await removeQueuedTransaction(item.clientId);
      sent++;
    } else if (res.status >= 400 && res.status < 500) {
      const data = await res.json().catch(() => null);
      await updateQueuedError(
        item,
        data?.error || `Ditolak server (${res.status})`
      );
      failed++;
    } else {
      break; // error server sementara, coba lagi nanti
    }
  }
  const remaining = (await listQueuedTransactions()).length;
  return { sent, failed, remaining };
}

/** Hapus cache service worker berisi data akun (saat keluar). */
export async function clearOfflineCaches(): Promise<void> {
  try {
    if (!("caches" in window)) return;
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith("duitku-")).map((k) => caches.delete(k))
    );
  } catch {
    // Abaikan: cache akan kedaluwarsa/diganti versi berikutnya.
  }
}
