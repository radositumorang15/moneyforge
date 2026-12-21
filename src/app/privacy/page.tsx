import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Flame } from "lucide-react";

export const metadata: Metadata = {
  title: "Kebijakan Privasi",
  description:
    "Bagaimana Duitku mengumpulkan, menggunakan, dan melindungi data keuangan pribadimu.",
};

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "1. Data yang kami kumpulkan",
    body: [
      "Saat kamu membuat akun, kami menyimpan nama, alamat email, dan kata sandi dalam bentuk hash (bukan teks asli). Saat kamu memakai Duitku, kami menyimpan data yang kamu masukkan sendiri: dompet, transaksi pemasukan dan pengeluaran, kategori, anggaran, tagihan, utang-piutang, catatan, serta portofolio investasi.",
      "Kami juga menyimpan data teknis yang diperlukan agar layanan berjalan, misalnya sesi login (cookie) dan preferensi tampilan seperti tema dan mata uang.",
    ],
  },
  {
    heading: "2. Isolasi data per akun",
    body: [
      "Setiap akun terisolasi. Data keuanganmu hanya dapat diakses melalui akunmu sendiri setelah kamu masuk dengan kata sandimu. Pengguna lain tidak dapat melihat dompet, transaksi, anggaran, maupun portofoliomu.",
      "Kami tidak menjual data pribadimu dan tidak membagikannya ke pihak ketiga untuk tujuan periklanan.",
    ],
  },
  {
    heading: "3. Penggunaan data",
    body: [
      "Data kamu digunakan semata-mata untuk menjalankan fitur Duitku: menampilkan ringkasan keuangan, menghitung anggaran dan kekayaan bersih, serta memantau nilai portofolio. Harga pasar investasi (bila ditampilkan) berasal dari penyedia data publik dan tidak dikaitkan dengan identitasmu.",
    ],
  },
  {
    heading: "4. Keamanan",
    body: [
      "Kata sandi disimpan sebagai hash dengan salt, sesi login memakai cookie httpOnly, dan koneksi ke layanan dilindungi HTTPS. Meski begitu, tidak ada sistem yang sepenuhnya bebas risiko: gunakan kata sandi yang kuat dan jangan bagikan ke siapa pun.",
    ],
  },
  {
    heading: "5. Ekspor dan penghapusan akun",
    body: [
      "Kamu berhak meminta salinan data keuanganmu (ekspor) dan meminta penghapusan akun beserta seluruh data terkait. Setelah akun dihapus, data keuanganmu dihapus dari sistem aktif kami dan tidak dapat dipulihkan, kecuali salinan cadangan yang akan terhapus mengikuti siklus retensi cadangan.",
    ],
  },
  {
    heading: "6. Cookie",
    body: [
      "Duitku menggunakan cookie yang diperlukan untuk menjaga sesi login dan preferensi. Kami tidak menggunakan cookie pelacak iklan pihak ketiga.",
    ],
  },
  {
    heading: "7. Perubahan kebijakan",
    body: [
      "Kebijakan ini dapat diperbarui dari waktu ke waktu. Perubahan penting akan diumumkan melalui aplikasi atau email terdaftar sebelum berlaku.",
    ],
  },
];

export default function PrivacyPage() {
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
          Kebijakan Privasi
        </h1>
        <p className="mt-2 text-sm text-text-2">
          Terakhir diperbarui: 21 Desember 2026. Kebijakan ini menjelaskan data
          apa yang Duitku simpan dan bagaimana kami melindunginya.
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
          <Link href="/terms" className="font-semibold text-accent hover:underline">
            Syarat &amp; Ketentuan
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
          <Link href="/terms" className="hover:text-text hover:underline">
            Syarat &amp; Ketentuan
          </Link>
        </div>
      </footer>
    </div>
  );
}
