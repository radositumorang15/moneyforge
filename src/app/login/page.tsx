"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Flame, Lock, Mail } from "lucide-react";
import { GoogleButton, GOOGLE_ERROR_MESSAGES } from "@/components/google-button";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code && GOOGLE_ERROR_MESSAGES[code]) {
      setError(GOOGLE_ERROR_MESSAGES[code]);
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Email atau kata sandi salah");
        return;
      }
      if (!data.user?.onboardingCompleted) {
        router.push("/onboarding");
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 min-h-dvh lg:grid-cols-2">
      {/* Left Hero Panel (exact DESIGN.md & screenshot aesthetic) */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-hero px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-10 text-white lg:p-12">
        <Link href="/" className="flex w-fit items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
          <span className="grid size-10 place-items-center rounded-2xl bg-white/15 backdrop-blur-md ring-1 ring-white/25">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </Link>

        {/* Matte Black Card Hero Visual (ilustrasi/contoh) */}
        <div className="my-8 flex flex-1 flex-col items-center justify-center lg:my-0">
          <div className="relative w-full max-w-[320px] rounded-[24px] bg-gradient-to-br from-[#1B1B1D] via-[#0A0A0A] to-[#141416] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] ring-1 ring-white/10">
            <div className="pointer-events-none absolute -right-10 -bottom-10 size-44 rounded-full bg-ember-600/25 blur-2xl" />
            <div className="flex items-center justify-between">
              <div className="h-8 w-11 rounded-md bg-gradient-to-br from-amber-300 via-amber-500 to-ember-500 opacity-90" />
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white">
                Contoh
              </span>
            </div>
            <p className="mt-8 text-xs text-white/50">Kekayaan Bersih (contoh)</p>
            <p className="mt-1 text-2xl font-semibold tabular tracking-[-0.02em]">
              <span className="opacity-55">Rp </span>84.250.000
            </p>
            <div className="mt-6 flex items-center justify-between text-xs text-white/60">
              <span className="tracking-widest">DUITKU BLACK</span>
              <span className="tabular tracking-widest">•••• 4367</span>
            </div>
          </div>
          <p className="mt-4 text-xs text-white/75">
            Kartu di atas hanya ilustrasi, bukan data akunmu.
          </p>
        </div>

        <div className="max-w-md">
          <h1 className="text-balance text-[38px] font-medium leading-[1.08] tracking-[-0.03em] lg:text-[56px]">
            Alat Modern untuk Keuangan Modern
          </h1>
          <p className="mt-3 text-sm text-white/80 lg:text-base">
            Catat pengeluaran dalam 10 detik, pantau anggaran, dan kelola portofolio investasi di satu tempat.
          </p>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="relative -mt-6 flex flex-col justify-center rounded-t-sheet bg-surface px-6 py-10 shadow-sheet lg:mt-0 lg:rounded-none lg:px-16 lg:shadow-none">
        <div className="mx-auto w-full max-w-md">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
            Masuk ke Akun
          </h2>
          <p className="mt-1.5 text-sm text-text-2">
            Setiap akun memiliki dompet, pengeluaran, dan portofolio terpisah.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-label font-medium text-text-2">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="login-email"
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
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-label font-medium text-text-2">
                  Kata Sandi
                </label>
                <Link
                  href="/forgot-password"
                  className="text-label font-semibold text-accent hover:underline"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
            </div>

            {error && (
              <div role="alert" className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                {error}
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {loading ? "Memproses..." : "Masuk"}
                {!loading && <ArrowRight className="size-4" />}
              </button>
            </div>
          </form>

          <GoogleButton />

          <p className="mt-6 text-center text-sm text-text-2">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-semibold text-accent hover:underline"
            >
              Daftar gratis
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
