"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Flame, MailWarning } from "lucide-react";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [state, setState] = useState<"loading" | "ok" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState(
    token
      ? ""
      : "Tautan verifikasi tidak lengkap: token tidak ditemukan. Minta tautan baru dari banner di aplikasi atau halaman Pengaturan."
  );
  const startedRef = useRef(false);

  useEffect(() => {
    if (!token || startedRef.current) return;
    startedRef.current = true;
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setState("error");
          setMessage(
            data?.error ||
              "Tautan verifikasi tidak valid atau sudah kedaluwarsa. Minta tautan baru dari banner di aplikasi atau halaman Pengaturan."
          );
          return;
        }
        setState("ok");
        setMessage(
          data?.email
            ? `Alamat email ${data.email} berhasil diverifikasi.`
            : "Alamat email Anda berhasil diverifikasi."
        );
      })
      .catch(() => {
        setState("error");
        setMessage("Gagal terhubung ke server. Periksa koneksi lalu buka tautan ini lagi.");
      });
  }, [token]);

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
            Verifikasi Email
          </h1>
          {state === "loading" ? (
            <p className="mt-4 text-sm text-text-2" role="status">
              Memverifikasi alamat email Anda...
            </p>
          ) : (
            <div
              role={state === "ok" ? "status" : "alert"}
              className={`mt-5 flex items-start gap-3 rounded-tile px-4 py-3 text-sm font-medium ${
                state === "ok"
                  ? "bg-positive/10 text-positive"
                  : "bg-negative/10 text-negative"
              }`}
            >
              {state === "ok" ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
              ) : (
                <MailWarning className="mt-0.5 size-5 shrink-0" />
              )}
              <span>{message}</span>
            </div>
          )}
          <Link
            href="/"
            className="mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
          >
            Ke Aplikasi
            <ArrowRight className="size-4" />
          </Link>
          <p className="mt-4 text-center text-sm text-text-2">
            Belum masuk?{" "}
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Masuk di sini
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center px-6 text-sm text-text-2">
          Memuat…
        </div>
      }
    >
      <VerifyEmailInner />
    </Suspense>
  );
}
