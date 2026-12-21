import Link from "next/link";
import { CloudOff, Flame } from "lucide-react";

export const metadata = { title: "Offline" };

/**
 * Halaman offline PWA: disajikan service worker dari cache saat
 * navigasi gagal karena tidak ada jaringan dan halaman belum ter-cache.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-page px-6 text-center text-text">
      <span className="grid size-14 place-items-center rounded-3xl bg-hero text-white">
        <Flame className="size-7" />
      </span>
      <h1 className="mt-5 flex items-center gap-2 text-2xl font-semibold">
        <CloudOff className="size-6" /> Kamu sedang offline
      </h1>
      <p className="mt-2 max-w-md text-sm text-text-2">
        Halaman ini belum tersimpan di perangkat. Halaman yang pernah dibuka
        tetap bisa dibaca dari cache, dan transaksi yang dicatat lewat
        tombol tambah saat offline tersimpan di perangkat lalu terkirim
        otomatis saat koneksi kembali.
      </p>
      <Link
        href="/"
        className="mt-6 flex h-12 items-center rounded-full bg-ink px-8 text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
      >
        Coba ke Beranda
      </Link>
    </div>
  );
}
