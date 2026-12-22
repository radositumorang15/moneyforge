import Link from "next/link";
import {
  ArrowRight,
  Flame,
  Lock,
  PieChart,
  Target,
  TrendingUp,
  Zap,
} from "lucide-react";

const FEATURES = [
  {
    icon: Zap,
    title: "Transaksi cepat",
    description:
      "Catat pemasukan dan pengeluaran dalam hitungan detik, dari dompet bank, e-wallet, maupun tunai — tanpa ribet.",
  },
  {
    icon: Target,
    title: "Anggaran per kategori",
    description:
      "Tetapkan batas belanja bulanan per kategori dan pantau sisa anggaran sebelum terlanjur boros.",
  },
  {
    icon: TrendingUp,
    title: "Portofolio investasi",
    description:
      "Pantau saham IDX, reksa dana, kripto, dan aset global lain dalam satu ringkasan kekayaan bersih.",
  },
  {
    icon: Lock,
    title: "Privasi per akun",
    description:
      "Setiap akun terisolasi: dompet, transaksi, dan portofoliomu hanya bisa diakses oleh akunmu sendiri.",
  },
];

export function Landing() {
  return (
    <div className="flex min-h-dvh flex-col">
      {/* Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
          <span className="grid size-10 place-items-center rounded-2xl bg-ember-500 text-white">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-full px-4 py-2 text-sm font-semibold text-text transition hover:bg-surface-2"
          >
            Masuk
          </Link>
          <Link
            href="/register"
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
          >
            Daftar gratis
          </Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="mx-auto grid grid-cols-1 w-full max-w-6xl flex-1 items-center gap-12 px-6 py-12 lg:grid-cols-2 lg:py-20">
        <div>
          <span className="inline-flex h-7 items-center rounded-full bg-ember-500/10 px-3 text-caption font-medium text-accent">
            Gratis · Data pribadi terisolasi per akun
          </span>
          <h1 className="mt-5 text-balance text-[40px] font-medium leading-[1.08] tracking-[-0.03em] lg:text-[56px]">
            Alat modern untuk keuangan modern
          </h1>
          <p className="mt-4 max-w-md text-base text-text-2 lg:text-lg">
            Duitku membantu kamu mencatat transaksi, menjaga anggaran, dan
            memantau investasi pribadi di satu tempat — sederhana, cepat, dan
            privat.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="flex h-13 items-center gap-2 rounded-full bg-ember-500 px-7 text-sm font-semibold text-white transition hover:bg-ember-600 active:scale-[0.98]"
            >
              Mulai daftar gratis
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="flex h-13 items-center rounded-full border border-line bg-surface px-7 text-sm font-semibold transition hover:bg-surface-2 active:scale-[0.98]"
            >
              Sudah punya akun? Masuk
            </Link>
          </div>
        </div>

        {/* Kartu contoh */}
        <div className="relative overflow-hidden rounded-card bg-hero p-8 text-white lg:p-12">
          <div className="relative mx-auto w-full max-w-[340px] rounded-[24px] bg-gradient-to-br from-[#1B1B1D] via-[#0A0A0A] to-[#141416] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)] ring-1 ring-white/10">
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
          <p className="mt-6 text-center text-sm text-white/85">
            Ilustrasi tampilan ringkasan keuanganmu di Duitku.
          </p>
        </div>
      </section>

      {/* Fitur */}
      <section className="mx-auto w-full max-w-6xl px-6 pb-16">
        <div className="flex items-center gap-2">
          <PieChart className="size-5 text-accent" />
          <h2 className="text-xl font-semibold tracking-[-0.02em] lg:text-2xl">
            Semua kebutuhan keuangan pribadi, satu aplikasi
          </h2>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-card border border-line bg-surface p-6 shadow-card dark:shadow-none"
            >
              <span className="grid size-11 place-items-center rounded-2xl bg-ember-500/10 text-accent">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-text-2">{f.description}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col items-center gap-4 rounded-card bg-hero px-6 py-10 text-center text-white">
          <h2 className="text-balance text-2xl font-medium tracking-[-0.02em] lg:text-3xl">
            Mulai kendali keuanganmu hari ini
          </h2>
          <p className="max-w-md text-sm text-white/85">
            Buat akun gratis, selesaikan pengaturan awal singkat, lalu catat
            transaksi pertamamu.
          </p>
          <Link
            href="/register"
            className="flex h-13 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-ink transition active:scale-[0.98]"
          >
            Daftar sekarang
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-6 py-6 text-sm text-text-2 sm:flex-row">
          <Link href="/" className="flex items-center gap-2 font-semibold text-text">
            <Flame className="size-4 text-accent" />
            Duitku
          </Link>
          <nav className="flex items-center gap-5">
            <Link href="/privacy" className="hover:text-text hover:underline">
              Kebijakan Privasi
            </Link>
            <Link href="/terms" className="hover:text-text hover:underline">
              Syarat &amp; Ketentuan
            </Link>
            <Link href="/login" className="hover:text-text hover:underline">
              Masuk
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
