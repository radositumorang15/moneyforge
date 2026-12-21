"use client";

import { useEffect, useState } from "react";
import { CloudOff, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "./providers";
import { removeQueuedTransaction } from "@/lib/offline-queue";

/**
 * Status antrean transaksi offline: jumlah menunggu sinkron, tombol
 * kirim sekarang, dan buang item yang ditolak server.
 */
export function OfflineStatus() {
  const { pendingOffline, refreshPendingOffline, syncOfflineNow } = useApp();
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (online && pendingOffline.length === 0) return null;

  async function sync() {
    setSyncing(true);
    try {
      await syncOfflineNow();
    } finally {
      setSyncing(false);
    }
  }

  async function discard(clientId: string) {
    await removeQueuedTransaction(clientId);
    await refreshPendingOffline();
  }

  return (
    <div
      role="status"
      className="mb-4 rounded-card border border-line bg-surface-2 px-4 py-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <CloudOff className="size-5 shrink-0 text-text-2" />
        <p className="min-w-0 flex-1 font-medium">
          {!online && "Kamu sedang offline. "}
          {pendingOffline.length > 0
            ? `${pendingOffline.length} transaksi menunggu sinkron ke server.`
            : "Transaksi yang dicatat offline akan tersimpan di perangkat dan terkirim saat online."}
        </p>
        {pendingOffline.length > 0 && (
          <button
            type="button"
            onClick={sync}
            disabled={syncing || !online}
            className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
          >
            <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Mengirim..." : "Kirim sekarang"}
          </button>
        )}
      </div>
      {pendingOffline.some((item) => item.lastError) && (
        <ul className="mt-2 space-y-1.5">
          {pendingOffline
            .filter((item) => item.lastError)
            .map((item) => (
              <li
                key={item.clientId}
                className="flex items-center justify-between gap-2 rounded-tile bg-negative/10 px-3 py-2 text-caption text-negative"
              >
                <span>
                  Ditolak server: {item.lastError} (dicatat{" "}
                  {new Date(item.queuedAt).toLocaleString("id-ID")})
                </span>
                <button
                  type="button"
                  onClick={() => discard(item.clientId)}
                  aria-label="Buang transaksi antrean yang ditolak"
                  className="flex shrink-0 items-center gap-1 font-semibold"
                >
                  <Trash2 className="size-3.5" /> Buang
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
