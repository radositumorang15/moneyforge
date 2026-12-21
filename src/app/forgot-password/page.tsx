"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Flame, Mail } from "lucide-react";

const GENERIC_MESSAGE =
  "Bila email terdaftar, tautan reset kata sandi telah dikirim ke alamat tersebut. Periksa kotak masuk (dan folder spam) kamu.";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        // Jangan bocorkan apakah email terdaftar: untuk kegagalan selain
        // jaringan, tetap tampilkan pesan generik yang sama. Hanya error
        // validasi format (400 dengan pesan jelas) yang diteruskan bila ada.
        const data = await res.json().catch(() => null);
        if (res.status === 400 && data?.error) {
          setError(data.error);
          return;
        }
      }
      setSent(true);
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
            Lupa Kata Sandi?
          </h1>
          <p className="mt-1.5 text-sm text-text-2">
            Masukkan email yang kamu pakai untuk mendaftar. Kami akan
            mengirimkan tautan untuk membuat kata sandi baru.
          </p>

          {sent ? (
            <div className="mt-7">
              <div
                role="status"
                className="flex items-start gap-3 rounded-tile bg-positive/10 px-4 py-3 text-sm font-medium text-positive"
              >
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                <span>{GENERIC_MESSAGE}</span>
              </div>
              <p className="mt-4 text-sm text-text-2">
                Belum menerima email? Tunggu beberapa menit, lalu{" "}
                <button
                  type="button"
                  onClick={() => setSent(false)}
                  className="font-semibold text-accent hover:underline"
                >
                  kirim ulang
                </button>
                .
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="forgot-email" className="mb-1.5 block text-label font-medium text-text-2">
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-text-2" />
                  <input
                    id="forgot-email"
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

              {error && (
                <div role="alert" className="rounded-tile bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {loading ? "Mengirim..." : "Kirim Tautan Reset"}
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
