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
cp .env.example .env.local   # lalu isi nilainya (lihat Konfigurasi di bawah)
npx tsx src/db/migrate.ts
npm run dev
```

## Konfigurasi (Environment Variables)

Lihat `.env.example` untuk daftar lengkapnya. Ringkasnya:

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Koneksi Neon PostgreSQL. |
| `APP_URL` | Untuk email reset | URL publik aplikasi; tautan reset kata sandi dibuat sebagai `${APP_URL}/reset-password?token=...`. |
| `RESEND_API_KEY` | Untuk email reset | API key [Resend](https://resend.com) untuk mengirim email lupa kata sandi. |
| `EMAIL_FROM` | Untuk email reset | Alamat pengirim, mis. `MoneyForge <no-reply@domain-anda>`; domain harus terverifikasi di Resend. |

Tanpa `RESEND_API_KEY`/`EMAIL_FROM`, endpoint lupa kata sandi tetap merespons generik tetapi **tidak mengirim email** (token tidak pernah dibocorkan ke respons/log). Atur variabel di `.env.local` untuk lokal, atau di dashboard Netlify (Site settings → Environment variables) untuk produksi.

## Migrasi Database

Skema dikelola oleh `src/db/migrate.ts` yang bersifat **idempoten** (memakai `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`), jadi aman dijalankan berulang kali, termasuk pada database yang sudah berisi data.

**Jalankan migrasi sebelum/saat deploy** setiap kali ada perubahan skema, agar kolom/tabel baru sudah ada saat kode baru melayani request:

```bash
# DATABASE_URL harus menunjuk ke database target (lokal: lewat .env.local;
# produksi: export DATABASE_URL=... dari Neon/Netlify terlebih dahulu)
npx tsx src/db/migrate.ts
```

Migrasi terbaru menambahkan: `wallets.account_number`, `bills.reminder_days`, `notes.pinned`, `notes.tags`, `users.notification_prefs`, dan tabel `duitku.password_reset_tokens`. Kode dirancang agar tidak crash bila migrasi belum dijalankan (membaca nilai default dan menolak penulisan field baru dengan pesan jelas), tetapi fitur baru (nomor rekening, pin/tag catatan, pengingat tagihan, preferensi notifikasi, reset kata sandi) baru berfungsi penuh setelah migrasi dijalankan.
