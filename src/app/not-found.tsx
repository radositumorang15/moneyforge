import type { Metadata } from "next";
import Link from "next/link";
import { Flame } from "lucide-react";

export const metadata: Metadata = {
  title: "Halaman Tidak Ditemukan",
  description: "Halaman yang kamu cari tidak ditemukan di Duitku.",
};

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-16 text-center">
      <Link href="/" className="flex items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
        <span className="grid size-11 place-items-center rounded-2xl bg-ember-500 text-white">
          <Flame className="size-5" />
        </span>
        <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
      </Link>

      <p className="mt-10 text-6xl font-semibold tabular tracking-[-0.03em] text-accent">
        404
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">
        Halaman tidak ditemukan
      </h1>
      <p className="mt-2 max-w-sm text-sm text-text-2">
        Halaman yang kamu cari mungkin sudah dipindah, dihapus, atau alamatnya
        salah ketik. Periksa kembali tautannya, atau kembali ke beranda.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="flex h-12 items-center rounded-full bg-ink px-6 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
        >
          Kembali ke Beranda
        </Link>
        <Link
          href="/login"
          className="flex h-12 items-center rounded-full border border-line bg-surface px-6 text-sm font-semibold transition hover:bg-surface-2 active:scale-[0.98]"
        >
          Masuk ke Akun
        </Link>
      </div>
    </div>
  );
}
