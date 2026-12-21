"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Flame, Lock, Mail, User } from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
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
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative flex flex-col justify-between overflow-hidden bg-hero px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-10 text-white lg:p-12">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-2xl bg-white/15 backdrop-blur-md ring-1 ring-white/25">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </div>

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
            Kategori bawaan Rupiah & Indonesia langsung siap digunakan.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label className="mb-1.5 block text-label font-medium text-text-2">
                Nama Lengkap
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  type="text"
                  required
                  placeholder="mis. Dina Pratama"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface pl-11 pr-4 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-label font-medium text-text-2">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                <input
                  type="email"
                  required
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
                  minLength={6}
                  placeholder="Minimal 6 karakter"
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
                {loading ? "Membuat akun..." : "Daftar & Lanjut"}
              </button>
              <button
                type="submit"
                disabled={loading}
                aria-label="Daftar"
                className="grid size-13 shrink-0 place-items-center rounded-full bg-ember-500 text-white transition hover:bg-ember-600 active:scale-[0.98]"
              >
                <ArrowRight className="size-5" />
              </button>
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-text-2">
            Sudah punya akun?{" "}
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
