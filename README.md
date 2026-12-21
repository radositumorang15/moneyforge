# MoneyForge — Duitku (Aplikasi Keuangan Pribadi & Investasi)

Aplikasi web keuangan pribadi & portofolio investasi berbasis **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Drizzle ORM**, dan **Neon PostgreSQL**.

## Fitur Utama
- **Autentikasi & Isolasi Multi-Akun**: Daftar, masuk, sesi cookie `HttpOnly`, dan onboarding 3 langkah.
- **Dashboard & Grafik Interaktif**: Hero gradien ember hangat, tab Pemasukan/Pengeluaran, grafik 6 bulan dengan tooltip hitam melayang, kartu dompet, tile kategori dengan perbandingan bulan lalu, dan ringkasan net worth.
- **Transaksi Cepat (< 10 detik)**: Pemasukan, pengeluaran, dan transfer antar dompet, pencarian, filter, pengelompokan per hari, duplikasi, soft delete, dan ekspor CSV/JSON.
- **Perencanaan**: Anggaran bulanan per kategori (peringatan otomatis 80% & 100%), target tabungan, tagihan berulang (sekali ketuk tandai lunas), utang/piutang, dan catatan keuangan.
- **Portofolio Investasi**: Saham, reksa dana, emas, kripto, SBN/obligasi, deposito; perhitungan average cost, unrealized/realized P/L, dividen, update harga manual, dan grafik donat alokasi aset.
- **Responsif & Aksesibel**: Mobile-first dengan navigasi bawah mengambang, sidebar di desktop, mode terang/gelap/sistem, dan mode privasi.

## Menjalankan Secara Lokal

```bash
npm install
# Atur DATABASE_URL dan SESSION_SECRET di .env.local
npx tsx src/db/migrate.ts
npm run dev
```
