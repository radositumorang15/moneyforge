"use client";

import { useState } from "react";
import { MailWarning, X } from "lucide-react";
import { useApp } from "./providers";

/**
 * Banner pengingat verifikasi email. Akun tetap bisa dipakai; banner
 * hanya pengingat dengan tombol kirim ulang (dibatasi server 3x/jam).
 */
export function VerifyEmailBanner() {
  const { user, setUser } = useApp();
  const [dismissed, setDismissed] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  if (!user || user.emailVerified !== false || dismissed) return null;

  async function resend() {
    setSending(true);
    setMessage("");
    try {
      const res = await fetch("/api/auth/resend-verification", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage(data?.error || "Gagal mengirim ulang email verifikasi.");
        return;
      }
      if (data?.alreadyVerified) {
        setUser((u) => (u ? { ...u, emailVerified: true } : u));
        return;
      }
      setMessage(data?.message || "Email verifikasi dikirim ulang.");
    } catch {
      setMessage("Gagal terhubung ke server. Periksa koneksi lalu coba lagi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-3 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
    >
      <MailWarning className="mt-0.5 size-5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Email belum terverifikasi</p>
        <p className="mt-0.5 text-text-2">
          Akunmu tetap bisa dipakai. Verifikasi {user.email} agar pemulihan
          akun lebih aman — buka tautan yang kami kirim ke emailmu.
        </p>
        {message && <p className="mt-1.5 font-medium">{message}</p>}
        <button
          type="button"
          onClick={resend}
          disabled={sending}
          className="mt-2 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
        >
          {sending ? "Mengirim..." : "Kirim ulang email verifikasi"}
        </button>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Sembunyikan pengingat verifikasi"
        className="grid size-8 shrink-0 place-items-center rounded-full text-text-2 hover:bg-surface-2"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
