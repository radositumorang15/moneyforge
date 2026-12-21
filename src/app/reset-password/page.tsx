"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Lock,
} from "lucide-react";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const mismatch = confirmPassword.length > 0 && confirmPassword !== password;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("Tautan reset tidak valid: token tidak ditemukan. Minta tautan baru dari halaman lupa kata sandi.");
      return;
    }
    if (password.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok. Periksa kembali kedua kolom kata sandi.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data?.error ||
            "Gagal mengatur ulang kata sandi. Tautan mungkin sudah kedaluwarsa atau pernah dipakai — minta tautan baru.",
        );
        return;
      }
      setSuccess(true);
    } catch {
      setError("Gagal terhubung ke server. Periksa koneksimu lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center px-6 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
          <span className="grid size-10 place-items-center rounded-2xl bg-ember-500 text-white">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md rounded-card border border-line bg-surface p-8 shadow-card">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">
            Buat Kata Sandi Baru
          </h1>
          <p className="mt-1.5 text-sm text-text-2">
            Masukkan kata sandi baru untuk akunmu, lalu masuk kembali dengan
            kata sandi tersebut.
          </p>

          {success ? (
            <div className="mt-7">
              <div
                role="status"
                className="flex items-start gap-3 rounded-tile bg-positive/10 px-4 py-3 text-sm font-medium text-positive"
              >
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                <span>
                  Kata sandi berhasil diubah. Silakan masuk dengan kata sandi
                  barumu.
                </span>
              </div>
              <Link
                href="/login"
                className="mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
              >
                Masuk Sekarang
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : !token ? (
            <div className="mt-7">
              <div role="alert" className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                Tautan reset tidak valid atau tidak lengkap. Minta tautan baru
                dari halaman lupa kata sandi.
              </div>
              <Link
                href="/forgot-password"
                className="mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
              >
                Minta Tautan Baru
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="reset-password" className="mb-1.5 block text-label font-medium text-text-2">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                  <input
                    id="reset-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby="reset-password-hint"
                    className="h-12 w-full rounded-tile border border-line bg-surface pl-11 pr-12 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    aria-pressed={showPassword}
                    className="absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-full text-text-2 transition hover:bg-surface-2 hover:text-text"
                  >
                    {showPassword ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                  </button>
                </div>
                <p id="reset-password-hint" className="mt-1.5 text-xs text-text-2">
                  Minimal 8 karakter. Agar lebih aman, gunakan 10+ karakter
                  dengan kombinasi huruf besar, huruf kecil, angka, dan simbol.
                </p>
              </div>

              <div>
                <label htmlFor="reset-confirm" className="mb-1.5 block text-label font-medium text-text-2">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                  <input
                    id="reset-confirm"
                    type={showConfirm ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi baru"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-invalid={mismatch}
                    aria-describedby={mismatch ? "reset-confirm-error" : undefined}
                    className={`h-12 w-full rounded-tile border bg-surface pl-11 pr-12 text-base focus:outline-none focus:ring-4 ${
                      mismatch
                        ? "border-negative focus:border-negative focus:ring-negative/15"
                        : "border-line focus:border-accent focus:ring-accent/15"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                    aria-pressed={showConfirm}
                    className="absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-full text-text-2 transition hover:bg-surface-2 hover:text-text"
                  >
                    {showConfirm ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                  </button>
                </div>
                {mismatch && (
                  <p id="reset-confirm-error" className="mt-1.5 text-xs font-medium text-negative">
                    Konfirmasi kata sandi belum cocok.
                  </p>
                )}
                {!mismatch && confirmPassword.length > 0 && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-positive">
                    <Check className="size-3.5" /> Kata sandi cocok.
                  </p>
                )}
              </div>

              {error && (
                <div role="alert" className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                  {error}{" "}
                  <Link href="/forgot-password" className="font-semibold underline">
                    Minta tautan baru
                  </Link>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {loading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
                {!loading && <ArrowRight className="size-4" />}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-text-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
            >
              <ArrowLeft className="size-4" />
              Kembali masuk
            </Link>
          </p>
          <p className="mt-4 text-center text-xs text-text-2">
            <Link href="/privacy" className="hover:text-text hover:underline">
              Kebijakan Privasi
            </Link>
            {" · "}
            <Link href="/terms" className="hover:text-text hover:underline">
              Syarat &amp; Ketentuan
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center px-6 text-sm text-text-2">
          Memuat…
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
