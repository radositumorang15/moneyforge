"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Flame, Lock, Mail, User } from "lucide-react";
import { GoogleButton } from "@/components/google-button";

// Kata sandi minimal 8 karakter (konsisten daftar/reset/ganti).
function passwordScore(password: string): number {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 10) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score; // 0–5
}

const STRENGTH_LABELS = ["", "Lemah", "Cukup", "Baik", "Kuat", "Sangat kuat"];

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const score = passwordScore(password);
  const mismatch = confirmPassword.length > 0 && confirmPassword !== password;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Kata sandi minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok. Periksa kembali kedua kolom kata sandi.");
      return;
    }
    if (!agreed) {
      setError("Kamu perlu menyetujui Syarat & Ketentuan dan Kebijakan Privasi untuk mendaftar.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mendaftar");
        return;
      }
      if (data.verification?.message) {
        // Tampilkan status verifikasi email sebelum lanjut onboarding.
        setNotice(data.verification.message);
        setTimeout(() => {
          router.push("/onboarding");
          router.refresh();
        }, 3500);
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 min-h-dvh lg:grid-cols-2">
      <div className="relative flex flex-col justify-between overflow-hidden bg-hero px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-10 text-white lg:p-12">
        <Link href="/" className="flex w-fit items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
          <span className="grid size-10 place-items-center rounded-2xl bg-white/15 backdrop-blur-md ring-1 ring-white/25">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </Link>

        <div className="my-10 max-w-md">
          <span className="glass inline-flex h-7 items-center rounded-full px-3 text-caption font-medium">
            Gratis · Data Pribadi Terisolasi
          </span>
          <h1 className="mt-4 text-balance text-[38px] font-medium leading-[1.08] tracking-[-0.03em] lg:text-[54px]">
            Mulai Kendali Keuanganmu Hari Ini
          </h1>
          <p className="mt-3 text-sm text-white/80 lg:text-base">
            Buat akun pribadimu untuk mengelola dompet bank, e-wallet, anggaran bulanan, dan investasi IDX maupun global.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { num: "< 10 dtk", lbl: "Input transaksi" },
            { num: "100%", lbl: "Privasi per akun" },
            { num: "IDX & FX", lbl: "Pantau investasi" },
          ].map((s) => (
            <div key={s.lbl} className="glass rounded-tile p-3">
              <p className="text-base font-semibold tabular">{s.num}</p>
              <p className="mt-0.5 text-[11px] text-white/75">{s.lbl}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="relative -mt-6 flex flex-col justify-center rounded-t-sheet bg-surface px-6 py-10 shadow-sheet lg:mt-0 lg:rounded-none lg:px-16 lg:shadow-none">
        <div className="mx-auto w-full max-w-md">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
            Buat Akun Baru
          </h2>
          <p className="mt-1.5 text-sm text-text-2">
            Kategori bawaan Rupiah &amp; Indonesia langsung siap digunakan.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="register-name" className="mb-1.5 block text-label font-medium text-text-2">
                Nama Lengkap
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="register-name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="mis. Dina Pratama"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface pl-11 pr-4 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="register-email" className="mb-1.5 block text-label font-medium text-text-2">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="register-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface pl-11 pr-4 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="register-password" className="mb-1.5 block text-label font-medium text-text-2">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Minimal 8 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="password-hint"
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
              <div id="password-hint" className="mt-2">
                <div className="flex gap-1" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      className={`h-1.5 flex-1 rounded-full ${
                        i <= score
                          ? score <= 1
                            ? "bg-negative"
                            : score <= 3
                              ? "bg-warning"
                              : "bg-positive"
                          : "bg-surface-2"
                      }`}
                    />
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-text-2">
                  {password.length > 0 && (
                    <span className="font-semibold text-text">
                      Kekuatan: {STRENGTH_LABELS[score] || "Terlalu pendek"}.{" "}
                    </span>
                  )}
                  Minimal 8 karakter. Agar lebih aman, gunakan 10+ karakter
                  dengan kombinasi huruf besar, huruf kecil, angka, dan simbol.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="register-confirm" className="mb-1.5 block text-label font-medium text-text-2">
                Konfirmasi Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="register-confirm"
                  type={showConfirm ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  aria-invalid={mismatch}
                  aria-describedby={mismatch ? "confirm-error" : undefined}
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
                <p id="confirm-error" className="mt-1.5 text-xs font-medium text-negative">
                  Konfirmasi kata sandi belum cocok.
                </p>
              )}
              {!mismatch && confirmPassword.length > 0 && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-positive">
                  <Check className="size-3.5" /> Kata sandi cocok.
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-start gap-3 text-sm text-text-2">
              <input
                type="checkbox"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 size-4.5 shrink-0 accent-[#e2541b]"
              />
              <span>
                Saya menyetujui{" "}
                <Link href="/terms" target="_blank" className="font-semibold text-accent hover:underline">
                  Syarat &amp; Ketentuan
                </Link>{" "}
                dan{" "}
                <Link href="/privacy" target="_blank" className="font-semibold text-accent hover:underline">
                  Kebijakan Privasi
                </Link>{" "}
                Duitku.
              </span>
            </label>

            {error && (
              <div role="alert" className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="rounded-tile bg-positive/10 px-4 py-3 text-sm font-medium text-positive">
                {notice} Mengalihkan ke onboarding...
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {loading ? "Membuat akun..." : "Daftar & Lanjut"}
                {!loading && <ArrowRight className="size-4" />}
              </button>
            </div>
          </form>

          <GoogleButton label="Daftar dengan Google" />

          <p className="mt-6 text-center text-sm text-text-2">
            Sudah punya akun?{" "}
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Masuk di sini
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
      </div>
    </div>
  );
}
