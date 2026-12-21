"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Flame, Lock, Mail } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Left Hero Panel (exact DESIGN.md & screenshot aesthetic) */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-hero px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-10 text-white lg:p-12">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-2xl bg-white/15 backdrop-blur-md ring-1 ring-white/25">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </div>

        {/* Matte Black Card Hero Visual */}
        <div className="my-8 flex flex-1 flex-col items-center justify-center lg:my-0">
          <div className="relative w-full max-w-[320px] rounded-[24px] bg-gradient-to-br from-[#1B1B1D] via-[#0A0A0A] to-[#141416] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] ring-1 ring-white/10">
            <div className="pointer-events-none absolute -right-10 -bottom-10 size-44 rounded-full bg-ember-600/25 blur-2xl" />
            <div className="flex items-center justify-between">
              <div className="h-8 w-11 rounded-md bg-gradient-to-br from-amber-300 via-amber-500 to-ember-500 opacity-90" />
              <span className="text-xs font-semibold tracking-[0.2em] text-white/60">
                DUITKU BLACK
              </span>
            </div>
            <p className="mt-8 text-xs text-white/50">Total Net Worth</p>
            <p className="mt-1 text-2xl font-semibold tabular tracking-[-0.02em]">
              <span className="opacity-55">Rp </span>84.250.000
            </p>
            <div className="mt-6 flex items-center justify-between text-xs text-white/60">
              <span className="tabular tracking-widest">•••• 4367</span>
              <span>08 / 32</span>
            </div>
          </div>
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
              <label className="mb-1.5 block text-label font-medium text-text-2">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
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
              <label className="mb-1.5 block text-label font-medium text-text-2">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface pl-11 pr-4 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={loading}
                className="flex h-13 flex-1 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {loading ? "Memproses..." : "Masuk"}
              </button>
              <button
                type="submit"
                disabled={loading}
                aria-label="Masuk"
                className="grid size-13 shrink-0 place-items-center rounded-full bg-ember-500 text-white transition hover:bg-ember-600 active:scale-[0.98]"
              >
                <ArrowRight className="size-5" />
              </button>
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-text-2">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-semibold text-accent hover:underline"
            >
              Daftar gratis
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
