"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing } from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/**
 * Pengaturan Web Push (FR-N2) di halaman Pengaturan.
 * Menampilkan status apa adanya: belum dikonfigurasi server (VAPID),
 * browser tidak mendukung, izin ditolak, atau aktif di perangkat ini.
 */
export function PushSettings() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<string>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const isSupported =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(isSupported);
    if (isSupported) setPermission(Notification.permission);
    try {
      const res = await fetch("/api/push");
      const data = await res.json().catch(() => ({}));
      setConfigured(Boolean(data.configured));
      setPublicKey(data.publicKey ?? null);
      setMigrationRequired(Boolean(data.migrationRequired));
    } catch {
      setConfigured(false);
    }
    if (isSupported) {
      try {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        setSubscribed(Boolean(sub));
      } catch {
        setSubscribed(false);
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function enable() {
    if (!publicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setMessage({
          ok: false,
          text: "Izin notifikasi tidak diberikan. Aktifkan lewat pengaturan browser bila berubah pikiran.",
        });
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      const json = sub.toJSON();
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribe",
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: data.error || "Gagal menyimpan langganan push." });
        return;
      }
      setSubscribed(true);
      setMessage({ ok: true, text: "Notifikasi push aktif di perangkat ini." });
    } catch {
      setMessage({ ok: false, text: "Gagal mengaktifkan notifikasi push di browser ini." });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "unsubscribe", endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      setSubscribed(false);
      setMessage({ ok: true, text: "Notifikasi push dimatikan di perangkat ini." });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test" }),
      });
      const data = await res.json().catch(() => ({}));
      setMessage(
        res.ok
          ? { ok: true, text: "Notifikasi uji terkirim. Periksa perangkatmu." }
          : { ok: false, text: data.error || "Gagal mengirim notifikasi uji." }
      );
    } catch {
      setMessage({ ok: false, text: "Terjadi kesalahan jaringan." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
        <BellRing className="size-5 text-accent" /> Notifikasi Push
      </h2>
      <p className="mb-4 text-sm text-text-2">
        Pengingat tagihan, peringatan anggaran, dan ringkasan dikirim ke
        perangkat ini walau aplikasi tertutup.
      </p>
      {configured === null || supported === null ? (
        <div aria-label="Memuat status push" className="h-12 animate-pulse rounded-tile bg-surface-2" />
      ) : migrationRequired ? (
        <p className="rounded-tile bg-surface-2 p-3.5 text-sm text-text-2">
          Fitur push membutuhkan migrasi database terbaru. Jalankan{" "}
          <code>npx tsx src/db/migrate.ts</code> lalu muat ulang halaman ini.
        </p>
      ) : !configured ? (
        <p className="rounded-tile bg-surface-2 p-3.5 text-sm text-text-2">
          Push belum dikonfigurasi di server (VAPID_PUBLIC_KEY /
          VAPID_PRIVATE_KEY belum diatur). Notifikasi di dalam aplikasi dan
          email tetap berjalan; lihat README untuk cara mengaktifkan push.
        </p>
      ) : !supported ? (
        <p className="rounded-tile bg-surface-2 p-3.5 text-sm text-text-2">
          Browser ini tidak mendukung Web Push. Coba Chrome/Edge/Firefox
          terbaru, atau tambahkan MoneyForge ke layar utama di iOS.
        </p>
      ) : permission === "denied" ? (
        <p className="rounded-tile bg-surface-2 p-3.5 text-sm text-text-2">
          Izin notifikasi diblokir untuk situs ini. Ubah lewat pengaturan
          browser (ikon gembok di bilah alamat), lalu muat ulang halaman ini.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {subscribed ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={test}
                className="flex h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                Kirim Notifikasi Uji
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={disable}
                className="flex h-11 items-center rounded-full bg-surface-2 px-5 text-sm font-semibold text-text-2 disabled:opacity-60"
              >
                Matikan di Perangkat Ini
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={enable}
              className="flex h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
            >
              {busy ? "Mengaktifkan..." : "Aktifkan Push di Perangkat Ini"}
            </button>
          )}
        </div>
      )}
      {message && (
        <p
          role="alert"
          className={`mt-3 rounded-tile p-3.5 text-sm ${
            message.ok ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative"
          }`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
