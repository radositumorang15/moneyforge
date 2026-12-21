"use client";

import { useEffect, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { useApp } from "./providers";
import {
  clearPin,
  isValidPinFormat,
  loadPinConfig,
  setPin,
  updatePinIdleMinutes,
  verifyPin,
} from "@/lib/pin";

/**
 * Pengaturan kunci PIN lokal (per perangkat). Hash PIN disimpan di
 * perangkat ini saja; PIN mentah tidak pernah disimpan/dikirim.
 */
export function PinSettings() {
  const { pinEnabled, refreshPinState, lockPinNow } = useApp();
  const [idleMinutes, setIdleMinutes] = useState(5);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const config = loadPinConfig();
    if (config) setIdleMinutes(config.idleMinutes);
  }, [pinEnabled]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!isValidPinFormat(newPin)) {
      setMessage({ ok: false, text: "PIN harus 4–8 digit angka." });
      return;
    }
    if (newPin !== confirmPin) {
      setMessage({ ok: false, text: "Konfirmasi PIN tidak sama." });
      return;
    }
    setSaving(true);
    try {
      if (pinEnabled) {
        const check = await verifyPin(currentPin);
        if (!check.ok) {
          setMessage({ ok: false, text: `PIN saat ini salah. ${check.message}` });
          return;
        }
      }
      await setPin(newPin, idleMinutes);
      refreshPinState();
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      setMessage({
        ok: true,
        text: pinEnabled
          ? "PIN berhasil diganti."
          : "Kunci PIN aktif di perangkat ini. Aplikasi akan terkunci saat dibuka dan setelah idle.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setMessage(null);
    const check = await verifyPin(currentPin);
    if (!check.ok) {
      setMessage({ ok: false, text: `Masukkan PIN saat ini untuk menonaktifkan. ${check.message}` });
      return;
    }
    clearPin();
    refreshPinState();
    setCurrentPin("");
    setMessage({ ok: true, text: "Kunci PIN dinonaktifkan di perangkat ini." });
  }

  const inputClass =
    "h-12 w-full rounded-tile border border-line bg-surface px-4 text-base tabular tracking-[0.3em] focus:border-accent focus:outline-none";

  return (
    <section className="rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line">
      <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">
        <Lock className="size-5 text-accent" /> Kunci PIN Aplikasi
      </h2>
      <p className="mb-4 text-caption text-text-2">
        Opsional, hanya di perangkat ini. Aplikasi terkunci saat dibuka dan
        setelah idle. Lupa PIN berarti keluar dan masuk ulang dengan kata
        sandi/Google. Status:{" "}
        <strong>{pinEnabled ? "Aktif" : "Nonaktif"}</strong>
      </p>
      <form onSubmit={save} className="space-y-3">
        {pinEnabled && (
          <div>
            <label htmlFor="pin-current" className="mb-1 block text-label text-text-2">
              PIN saat ini
            </label>
            <input
              id="pin-current"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ""))}
              className={inputClass}
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pin-new" className="mb-1 block text-label text-text-2">
              {pinEnabled ? "PIN baru" : "PIN (4–8 digit)"}
            </label>
            <input
              id="pin-new"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="pin-confirm" className="mb-1 block text-label text-text-2">
              Konfirmasi PIN
            </label>
            <input
              id="pin-confirm"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label htmlFor="pin-idle" className="mb-1 block text-label text-text-2">
            Kunci otomatis setelah idle
          </label>
          <select
            id="pin-idle"
            value={idleMinutes}
            onChange={(e) => {
              const v = Number(e.target.value);
              setIdleMinutes(v);
              if (pinEnabled) {
                updatePinIdleMinutes(v);
                refreshPinState();
              }
            }}
            className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base"
          >
            <option value={1}>1 menit</option>
            <option value={5}>5 menit</option>
            <option value={15}>15 menit</option>
            <option value={30}>30 menit</option>
          </select>
        </div>
        {message && (
          <p
            role="alert"
            className={`rounded-tile p-3.5 text-sm ${
              message.ok ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative"
            }`}
          >
            {message.text}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
          >
            <ShieldCheck className="size-4" />
            {saving ? "Menyimpan..." : pinEnabled ? "Ganti PIN" : "Aktifkan PIN"}
          </button>
          {pinEnabled && (
            <>
              <button
                type="button"
                onClick={lockPinNow}
                className="h-11 rounded-full bg-surface px-5 text-sm font-medium md:bg-surface-2"
              >
                Kunci sekarang
              </button>
              <button
                type="button"
                onClick={remove}
                className="h-11 rounded-full bg-negative/10 px-5 text-sm font-semibold text-negative"
              >
                Nonaktifkan PIN
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
