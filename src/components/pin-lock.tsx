"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Delete, Flame, Lock } from "lucide-react";
import { useApp } from "./providers";
import { clearPin, verifyPin } from "@/lib/pin";
import { clearOfflineCaches } from "@/lib/offline-queue";

/**
 * Layar kunci PIN lokal. PIN diverifikasi terhadap hash PBKDF2 di
 * perangkat. Lupa PIN = keluar (PIN dihapus) dan masuk ulang dengan
 * kata sandi/Google, sesuai FR-A4.
 */
export function PinLockScreen() {
  const router = useRouter();
  const { pinEnabled, pinLocked, unlockPin, refreshPinState, setUser } = useApp();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  if (!pinEnabled || !pinLocked) return null;

  async function submit(value: string) {
    setChecking(true);
    setError("");
    const result = await verifyPin(value);
    setChecking(false);
    if (result.ok) {
      setPin("");
      unlockPin();
    } else {
      setPin("");
      setError(result.message);
    }
  }

  function press(digit: string) {
    if (checking || pin.length >= 8) return;
    setPin(pin + digit);
    setError("");
  }

  async function forgotPin() {
    const ok = confirm(
      "Lupa PIN? Kamu akan keluar dari akun di perangkat ini dan PIN dihapus. Masuk lagi dengan kata sandi atau Google untuk melanjutkan."
    );
    if (!ok) return;
    clearPin();
    refreshPinState();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    await clearOfflineCaches();
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kunci PIN aplikasi"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-hero px-6 text-white"
    >
      <span className="grid size-14 place-items-center rounded-3xl bg-white/15 ring-1 ring-white/25">
        <Flame className="size-7" />
      </span>
      <h2 className="mt-5 flex items-center gap-2 text-2xl font-semibold">
        <Lock className="size-5" /> Masukkan PIN
      </h2>
      <p className="mt-1 text-sm text-white/75">
        Aplikasi terkunci di perangkat ini.
      </p>

      <div className="mt-6 flex h-4 items-center gap-2" aria-label={`${pin.length} digit terisi`}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <span
            key={i}
            className={`size-3 rounded-full ${i < pin.length ? "bg-white" : "bg-white/30"}`}
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 max-w-xs text-center text-sm font-medium text-white">
          {error}
        </p>
      )}

      <div className="mt-6 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => press(d)}
            disabled={checking}
            className="grid size-16 place-items-center rounded-full bg-white/10 text-2xl font-semibold ring-1 ring-white/20 transition active:scale-95 disabled:opacity-60"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={forgotPin}
          className="grid size-16 place-items-center rounded-full text-xs font-semibold text-white/85 underline-offset-2 hover:underline"
        >
          Lupa PIN
        </button>
        <button
          type="button"
          onClick={() => press("0")}
          disabled={checking}
          className="grid size-16 place-items-center rounded-full bg-white/10 text-2xl font-semibold ring-1 ring-white/20 transition active:scale-95 disabled:opacity-60"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => setPin((p) => p.slice(0, -1))}
          aria-label="Hapus digit terakhir"
          className="grid size-16 place-items-center rounded-full text-white/85 transition active:scale-95"
        >
          <Delete className="size-6" />
        </button>
      </div>

      {pin.length >= 4 && (
        <button
          type="button"
          onClick={() => submit(pin)}
          disabled={checking}
          className="mt-5 h-12 rounded-full bg-white px-8 text-sm font-semibold text-ink disabled:opacity-60"
        >
          {checking ? "Memeriksa..." : "Buka Kunci"}
        </button>
      )}
      <p className="mt-5 max-w-xs text-center text-caption text-white/65">
        Ketik PIN lengkap (4–8 digit), lalu ketuk Buka Kunci.
      </p>
    </div>
  );
}
