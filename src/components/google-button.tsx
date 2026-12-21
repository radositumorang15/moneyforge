"use client";

import { useEffect, useState } from "react";

/**
 * Tombol Masuk dengan Google; tampil hanya bila server mengonfigurasi
 * GOOGLE_CLIENT_ID/SECRET (dicek lewat API status publik).
 */
export function GoogleButton({ label = "Masuk dengan Google" }: { label?: string }) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setEnabled(Boolean(data?.googleEnabled)))
      .catch(() => setEnabled(false));
  }, []);

  if (!enabled) return null;

  return (
    <div className="mt-5">
      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className="text-caption text-text-2">atau</span>
        <span className="h-px flex-1 bg-line" />
      </div>
      <a
        href="/api/auth/google"
        className="mt-4 flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-line bg-surface text-sm font-semibold text-text transition hover:bg-surface-2"
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.1 3.7-8.8z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5L1.3 17.2C3.3 21.2 7.3 24 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.8C.5 8.4 0 10.1 0 12s.5 3.6 1.3 5.2l3.9-2.8z"
          />
          <path
            fill="#EA4335"
            d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.8 1.3 6.8l3.9 2.8c.9-2.9 3.6-4.9 6.8-4.9z"
          />
        </svg>
        {label}
      </a>
    </div>
  );
}

export const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_belum_dikonfigurasi:
    "Login Google belum dikonfigurasi di server. Masuk dengan email dan kata sandi.",
  google_dibatalkan: "Login Google dibatalkan. Coba lagi atau masuk dengan email.",
  google_state_tidak_valid:
    "Sesi login Google tidak valid (mungkin kedaluwarsa). Coba lagi dari tombol Masuk dengan Google.",
  google_email_belum_terverifikasi:
    "Email Google Anda belum terverifikasi, jadi akun tidak ditautkan otomatis. Masuk dengan kata sandi, atau verifikasi email di Google lalu coba lagi.",
  google_butuh_migrasi:
    "Login Google membutuhkan migrasi database terbaru di server. Masuk dengan email untuk sementara.",
  google_gagal: "Login Google gagal. Coba lagi atau masuk dengan email dan kata sandi.",
};
