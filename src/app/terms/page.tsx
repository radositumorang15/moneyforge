import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Flame } from "lucide-react";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan",
  description:
    "Syarat dan ketentuan penggunaan aplikasi keuangan pribadi Duitku.",
};

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "1. Layanan Duitku",
    body: [
      "Duitku adalah aplikasi pencatatan keuangan pribadi: mencatat transaksi, mengelola dompet dan anggaran, serta memantau portofolio investasi yang kamu masukkan sendiri. Duitku bukan bank, bukan lembaga keuangan, dan tidak menyimpan atau memindahkan dana kamu.",
    ],
  },
  {
    heading: "2. Bukan nasihat keuangan",
    body: [
      "Seluruh informasi, ringkasan, dan perhitungan di Duitku bersifat informatif berdasarkan data yang kamu masukkan. Duitku tidak memberikan nasihat keuangan, investasi, pajak, atau hukum. Keputusan keuangan dan investasi sepenuhnya menjadi tanggung jawabmu; pertimbangkan berkonsultasi dengan penasihat berlisensi bila diperlukan.",
      "Data harga pasar yang ditampilkan dapat tertunda atau tidak akurat dan tidak boleh dijadikan satu-satunya dasar keputusan transaksi.",
    ],
  },
  {
    heading: "3. Akun dan keamanan",
    body: [
      "Kamu bertanggung jawab atas kebenaran data pendaftaran, menjaga kerahasiaan kata sandi, dan seluruh aktivitas yang terjadi melalui akunmu. Segera ubah kata sandi bila kamu mencurigai akses tidak sah.",
      "Satu akun ditujukan untuk satu pengguna. Data setiap akun terisolasi dan hanya dapat diakses oleh pemilik akun tersebut.",
    ],
  },
  {
    heading: "4. Penggunaan yang wajar",
    body: [
      "Kamu setuju untuk tidak menyalahgunakan layanan, antara lain: mencoba mengakses data pengguna lain, mengganggu atau membebani sistem, merekayasa balik layanan untuk tujuan yang melanggar hukum, atau menggunakan Duitku untuk aktivitas ilegal.",
    ],
  },
  {
    heading: "5. Data kamu",
    body: [
      "Data keuangan yang kamu masukkan tetap milikmu. Kamu dapat meminta ekspor data dan penghapusan akun sebagaimana dijelaskan dalam Kebijakan Privasi. Kamu bertanggung jawab atas keakuratan data yang kamu masukkan; perhitungan aplikasi mengikuti data tersebut apa adanya.",
    ],
  },
  {
    heading: "6. Ketersediaan layanan",
    body: [
      "Kami berupaya menjaga Duitku tetap tersedia dan akurat, tetapi layanan disediakan \"sebagaimana adanya\" tanpa jaminan bebas gangguan atau bebas kesalahan. Fitur dapat ditambah, diubah, atau dihentikan dengan pemberitahuan yang wajar.",
    ],
  },
  {
    heading: "7. Batasan tanggung jawab",
    body: [
      "Sejauh diizinkan hukum yang berlaku, Duitku tidak bertanggung jawab atas kerugian yang timbul dari keputusan keuangan berdasarkan data di aplikasi, kesalahan input pengguna, atau gangguan layanan di luar kendali wajar kami.",
    ],
  },
  {
    heading: "8. Perubahan syarat",
    body: [
      "Syarat ini dapat diperbarui dari waktu ke waktu. Dengan tetap menggunakan Duitku setelah perubahan berlaku, kamu dianggap menyetujui syarat yang baru. Perubahan penting akan diumumkan melalui aplikasi atau email terdaftar.",
    ],
  },
];

export default function TermsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Duitku — kembali ke beranda">
          <span className="grid size-10 place-items-center rounded-2xl bg-ember-500 text-white">
            <Flame className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-[-0.02em]">Duitku</span>
        </Link>
        <Link
          href="/login"
          className="rounded-full px-4 py-2 text-sm font-semibold transition hover:bg-surface-2"
        >
          Masuk
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        <h1 className="text-3xl font-semibold tracking-[-0.02em]">
          Syarat &amp; Ketentuan
        </h1>
        <p className="mt-2 text-sm text-text-2">
          Terakhir diperbarui: 21 Desember 2026. Dengan mendaftar dan
          menggunakan Duitku, kamu menyetujui syarat berikut.
        </p>

        <div className="mt-8 space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.heading}>
              <h2 className="text-lg font-semibold">{s.heading}</h2>
              {s.body.map((p) => (
                <p key={p.slice(0, 32)} className="mt-2 text-sm leading-6 text-text-2">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>

        <p className="mt-10 text-sm text-text-2">
          Lihat juga{" "}
          <Link href="/privacy" className="font-semibold text-accent hover:underline">
            Kebijakan Privasi
          </Link>
          .
        </p>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-6 text-sm text-text-2">
          <Link href="/" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
            <ArrowLeft className="size-4" />
            Kembali ke Beranda
          </Link>
          <Link href="/privacy" className="hover:text-text hover:underline">
            Kebijakan Privasi
          </Link>
        </div>
      </footer>
    </div>
  );
}
