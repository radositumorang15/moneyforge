# MoneyForge — Duitku (Aplikasi Keuangan Pribadi & Investasi)

Aplikasi web keuangan pribadi & portofolio investasi berbasis **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Drizzle ORM**, dan **Neon PostgreSQL**.

## Fitur Utama
- **Autentikasi & Isolasi Multi-Akun**: Daftar, masuk, sesi cookie `HttpOnly`, onboarding 3 langkah, verifikasi email (tautan 24 jam, kirim ulang; akun tetap bisa dipakai sebelum terverifikasi dengan banner pengingat), login Google OAuth (aktif bila `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` diatur), kata sandi minimal 8 karakter di daftar/reset/ganti, rate limiting endpoint auth, dan audit log perubahan penting.
- **Dashboard & Grafik Interaktif**: Hero gradien ember hangat, tab Pemasukan/Pengeluaran, grafik 6 bulan dengan tooltip hitam melayang, kartu dompet, tile kategori dengan perbandingan bulan lalu, dan ringkasan net worth.
- **Transaksi Cepat (< 10 detik)**: Pemasukan, pengeluaran, dan transfer antar dompet dengan keypad nominal, mata uang asing + kurs (nominal asal tersimpan, saldo/laporan memakai hasil konversi ke mata uang utama), split kategori, lampiran struk, pencarian, filter, pengelompokan per hari, duplikasi, soft delete, impor CSV, dan ekspor CSV/PDF/JSON.
- **Perencanaan**: Anggaran bulanan per kategori (peringatan otomatis 80% & 100%), target tabungan, tagihan berulang (sekali ketuk tandai lunas), utang/piutang, dan catatan keuangan.
- **Portofolio Investasi**: Saham, reksa dana, emas, kripto, SBN/obligasi, deposito; perhitungan average cost, unrealized/realized P/L, dividen, update harga manual, dan grafik donat alokasi aset.
- **Penjadwal & Notifikasi**: Transaksi berulang harian/mingguan/bulanan, pengingat tagihan & setoran rutin DCA, peringatan anggaran 80%/100%, ringkasan mingguan/bulanan, salin anggaran rollover otomatis, harga kripto otomatis (CoinGecko) + kurs USD/IDR harian, penanda harga usang, notifikasi in-app, email (Resend), dan Web Push (VAPID) — semua dijalankan job cron idempoten.
- **PWA & Offline**: Dapat dipasang di layar utama (manifest + ikon), halaman yang pernah dibuka dan data baca terakhir tersedia offline dari cache service worker (yang sama dengan Web Push), transaksi quick-add saat offline masuk antrean IndexedDB dan terkirim otomatis saat online (idempoten, status menunggu sinkron tampil), serta kunci PIN lokal opsional per perangkat (hash PBKDF2, kunci saat dibuka/idle, lupa PIN = keluar dan masuk ulang).
- **Responsif & Aksesibel**: Mobile-first dengan navigasi bawah mengambang, sidebar di desktop, mode terang/gelap/sistem, mode privasi yang tersinkron antar perangkat (termasuk tooltip/sumbu grafik), pilihan format tanggal (`dd MMM yyyy`/`dd/mm/yyyy`), dan bahasa ID/EN untuk kerangka UI utama (navigasi, judul halaman utama, tombol umum; isi detail halaman masih Bahasa Indonesia).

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
| `APP_URL` | Untuk email & OAuth | URL publik aplikasi; tautan email dibuat dari sini (`/reset-password`, `/verify-email`) dan redirect URI Google adalah `${APP_URL}/api/auth/google/callback`. |
| `SESSION_SECRET` | Dianjurkan | Penandatangan HMAC state OAuth Google. Sesi login adalah token acak ter-hash di DB, jadi menggantinya tidak mengeluarkan pengguna. |
| `RESEND_API_KEY` | Untuk email | API key [Resend](https://resend.com) untuk email reset kata sandi, verifikasi email, pengingat tagihan, dan ringkasan. |
| `EMAIL_FROM` | Untuk email | Alamat pengirim, mis. `MoneyForge <no-reply@domain-anda>`; domain harus terverifikasi di Resend. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Untuk login Google | OAuth Client (Web) dari Google Cloud Console. Daftarkan redirect URI `${APP_URL}/api/auth/google/callback` persis. Tanpa ini tombol Google tidak tampil. |
| `CRON_SECRET` | Untuk penjadwal | Secret endpoint `/api/cron` (header `Authorization: Bearer …` atau `x-cron-secret`). Tanpa ini endpoint menolak semua permintaan (503). Buat dengan `openssl rand -hex 32`. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Untuk Web Push | Pasangan kunci VAPID dari `npx web-push generate-vapid-keys`. Tanpa ini push nonaktif; notifikasi in-app/email tetap jalan. |
| `VAPID_SUBJECT` | Opsional | Kontak pemilik untuk push service, mis. `mailto:admin@domain-anda`. |

Tanpa `RESEND_API_KEY`/`EMAIL_FROM`, endpoint lupa kata sandi tetap merespons generik tetapi **tidak mengirim email** (token tidak pernah dibocorkan ke respons/log). Verifikasi email berperilaku sama amannya: akun baru **tetap bisa masuk dan dipakai**, statusnya "belum terverifikasi" dengan banner pengingat dan tombol kirim ulang; begitu Resend dikonfigurasi, kirim ulang dari banner/Pengaturan akan mengirim tautan verifikasi (berlaku 24 jam). Pengguna lama dianggap terverifikasi (backfill saat migrasi). Atur variabel di `.env.local` untuk lokal, atau di dashboard Netlify (Site settings → Environment variables) untuk produksi.

### Login Google

1. Di [Google Cloud Console](https://console.cloud.google.com/apis/credentials), buat **OAuth Client ID** tipe *Web application*.
2. Tambahkan **Authorized redirect URI**: `https://duitku-moneyforge.netlify.app/api/auth/google/callback` (sesuaikan dengan `APP_URL`; untuk lokal `http://localhost:3000/api/auth/google/callback`).
3. Atur `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di environment, lalu deploy ulang. Tombol "Masuk dengan Google" muncul otomatis di halaman masuk/daftar.
4. Akun Google baru dibuat tanpa kata sandi lokal (bisa dibuat kemudian di Pengaturan atau lewat lupa kata sandi). Penautan ke akun email yang sudah ada hanya terjadi bila Google menyatakan email tersebut terverifikasi.

## Migrasi Database

Skema dikelola oleh `src/db/migrate.ts` yang bersifat **idempoten** (memakai `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`), jadi aman dijalankan berulang kali, termasuk pada database yang sudah berisi data.

**Di Netlify migrasi berjalan otomatis saat deploy**: perintah build di `netlify.toml` menjalankan `scripts/migrate-if-configured.mjs` sebelum `npm run build`, memakai `DATABASE_URL` dari environment Netlify (`tsx` adalah devDependency dan terpasang saat build). Jadi deploy berikutnya otomatis bermigrasi — tidak perlu menjalankan manual. Pengaman: bila `DATABASE_URL` tidak ada di lingkungan build, migrasi dilewati dengan peringatan jelas di log build dan build tetap jalan; bila `DATABASE_URL` ada tetapi migrasi gagal, build digagalkan agar kode baru tidak melayani request dengan skema lama.

Untuk lokal / database lain, jalankan manual:

```bash
# DATABASE_URL harus menunjuk ke database target (lokal: lewat .env.local;
# produksi: export DATABASE_URL=... dari Neon/Netlify terlebih dahulu)
npx tsx src/db/migrate.ts
```

Migrasi terbaru (Batch E) menambahkan `users.email_verified_at` (pengguna lama di-backfill terverifikasi hanya saat kolom pertama ditambahkan), `users.date_format`/`language`, `password_hash` boleh null (akun Google-only), tabel `duitku.email_verification_tokens`, `duitku.auth_accounts`, `duitku.audit_log`, `duitku.rate_limit_hits`, serta kolom transaksi mata uang asing `transactions.currency`/`original_amount`/`fx_rate` dan `transactions.client_id` (idempotensi antrean offline). Batch D menambahkan `duitku.transaction_splits` dan `duitku.attachments`; Batch C menambahkan `duitku.recurring_rules`, `duitku.recurring_executions`, `duitku.dca_reminders`, `duitku.push_subscriptions`, `duitku.fx_rates`, `duitku.job_runs`, dan kolom terkait. Kode dirancang agar tidak crash bila migrasi belum dijalankan (membaca nilai default, email dianggap terverifikasi, dan menolak penulisan field baru dengan pesan 503 yang jelas), tetapi fitur baru baru berfungsi penuh setelah migrasi dijalankan.

## Penjadwal (Cron)

Job terjadwal berjalan lewat endpoint `POST /api/cron` yang dilindungi `CRON_SECRET`. Setiap pemanggilan menjalankan — secara **idempoten** (aman diulang, dedupe lewat `notifications.dedupe_key`, `recurring_executions`, dan upsert per tanggal) — untuk semua pengguna:

1. Harga otomatis aset `priceSource=auto` (kripto via CoinGecko publik; saham/reksa dana/emas/SBN tetap manual karena tidak ada API publik gratis yang stabil) + kurs USD/IDR harian (Frankfurter, cadangan open.er-api) tersimpan di `fx_rates`/`price_history`. Kegagalan per aset dicatat di hasil job, tidak menggagalkan job.
2. Transaksi berulang yang jatuh tempo (catch-up maks. 31 per aturan per pemanggilan; sisa tanggal lama dilewati dan dicatat).
3. Tagihan periode berikut yang terlewat, pengingat tagihan sesuai `reminderDays`, jatuh tempo, dan terlambat (maks. seminggu sekali).
4. Salin anggaran periode baru dari periode lalu untuk anggaran `rollover=true` (sisa dibawa masuk), lalu peringatan anggaran 80%/100% (termasuk anggaran total).
5. Pengingat setoran rutin DCA, ringkasan mingguan (Senin–Rabu, isi minggu lalu) dan bulanan (awal periode, isi periode lalu) sesuai preferensi, serta peringatan harga usang (> 7 hari, maks. seminggu sekali per aset).

Notifikasi selalu tersimpan in-app; email dikirim via Resend bila `RESEND_API_KEY`/`EMAIL_FROM` diatur (pengingat jatuh tempo/terlambat + ringkasan), dan Web Push dikirim bila VAPID diatur dan perangkat berlangganan dari halaman Pengaturan. Hasil tiap pemanggilan tercatat di tabel `duitku.job_runs` dan dikembalikan sebagai JSON ringkasan.

**Di Netlify** sudah disertakan Scheduled Function `netlify/functions/cron-daily.mjs` (jadwal `0 1 * * *` UTC = 08.00 WIB) yang memanggil `/api/cron` dengan `CRON_SECRET` dari environment — cukup atur `CRON_SECRET` di dashboard Netlify lalu deploy. Catatan: Scheduled Functions Netlify hanya berjalan pada deploy produksi.

**Cron eksternal** (alternatif/cadangan), mis. cron-job.org, GitHub Actions, atau crontab server:

```bash
curl -X POST https://duitku-moneyforge.netlify.app/api/cron \
  -H "Authorization: Bearer $CRON_SECRET"
# atau: -H "x-cron-secret: $CRON_SECRET"
```

Jadwalkan minimal sekali sehari; lebih sering (mis. tiap jam) juga aman karena idempoten.

## PWA, Offline & Kunci PIN

- **Pasang aplikasi**: buka situs di Chrome/Android atau Safari/iOS lalu pilih "Tambahkan ke Layar Utama"/"Install app". Manifest (`src/app/manifest.ts`) dan ikon (`public/icon-*.png`, `public/icon.svg`) sudah disertakan.
- **Baca offline**: service worker (`public/sw.js`, yang sama dengan Web Push) meng-cache shell halaman yang pernah dibuka dan respons API baca terakhir (dashboard, transaksi, dompet, kategori, laporan, investasi, anggaran, notifikasi) dengan strategi network-first. Halaman yang belum pernah dibuka menampilkan halaman `/offline`.
- **Catat offline**: quick-add saat offline (atau jaringan gagal) menyimpan transaksi ke antrean IndexedDB di perangkat dengan `clientId` idempoten; banner "menunggu sinkron" tampil dan pengiriman otomatis terjadi saat online. Item yang ditolak server ditandai dan bisa dibuang dari banner. Dompet/kategori untuk quick-add offline memakai salinan terakhir yang ter-cache di perangkat.
- **Kunci PIN**: aktifkan di Pengaturan → Kunci PIN Aplikasi. PIN 4–8 digit disimpan sebagai hash PBKDF2 + salt di perangkat itu saja (tidak pernah dikirim ke server), mengunci saat aplikasi dibuka dan setelah idle (1/5/15/30 menit). Lupa PIN = keluar dan masuk ulang dengan kata sandi/Google; PIN terhapus. Cache offline berisi data akun di perangkat, jadi PIN dianjurkan untuk perangkat bersama.

## Keamanan

- Sesi cookie `HttpOnly` + `SameSite=Lax` (Secure di produksi), token sesi ter-hash SHA-256 di DB, kata sandi scrypt.
- Header keamanan di `next.config.ts`: CSP (tanpa merusak Next/Recharts), HSTS, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- CSRF lapis kedua di `src/proxy.ts`: mutasi API wajib se-Origin (bila header Origin/Referer ada) dan `Sec-Fetch-Site: cross-site` ditolak; `/api/cron` dikecualikan karena diautentikasi `CRON_SECRET`. Proxy yang sama memberi rate limit generik 240 mutasi/menit/IP (in-memory per instance serverless).
- Rate limit endpoint auth (login 10/15 mnt, daftar 5/jam, lupa kata sandi 5/jam, reset 10/jam, kirim ulang verifikasi 3/jam, ganti kata sandi 10/15 mnt; per IP+email) memakai tabel `duitku.rate_limit_hits` agar berlaku global antar instance, dengan fallback in-memory per instance bila tabel belum dimigrasi.
- Audit log (`duitku.audit_log`) mencatat daftar/masuk (termasuk Google), verifikasi email, ganti/reset kata sandi, hapus akun, ubah pengaturan, dan buat/ubah/hapus transaksi. `user_id` tanpa FK agar catatan hapus akun bertahan.

### Kenapa RLS PostgreSQL tidak diaktifkan

PRD meminta RLS + `app.user_id` per request. Itu **tidak aman diaktifkan** pada arsitektur saat ini: aplikasi terhubung sebagai pemilik tabel lewat driver Neon HTTP (tiap query adalah request HTTP terpisah, tanpa sesi persisten untuk `SET app.user_id`), sehingga policy tidak berlaku bagi owner kecuali `FORCE ROW LEVEL SECURITY` — yang akan memblokir semua query, termasuk cron lintas pengguna, karena tidak ada `app.user_id` yang terpasang. Mengaktifkan RLS secara benar membutuhkan peran DB non-owner terpisah untuk aplikasi, koneksi transaksional per request yang memasang `set_config('app.user_id', ..., true)`, dan jalur khusus cron — perubahan infrastruktur di luar cakupan batch ini. Sebagai gantinya isolasi ditegakkan di aplikasi: setiap query difilter `user_id`, setiap ID relasi dari klien divalidasi kepemilikannya (`src/server/services/ownership.ts`, ID milik orang lain ditolak seolah tidak ditemukan), view saldo mensyaratkan `t.user_id = w.user_id`, dan predikat kepemilikan murni dites di `tests/money-math.test.ts`.

## Tes & CI

```bash
npm test          # tes unit logika uang murni (node:test + tsx, tanpa DB)
npx tsc --noEmit  # typecheck
npm run build     # build produksi (butuh DATABASE_URL, boleh dummy)
```

Tes di `tests/` mencakup periode `monthStartDay`/timezone, header anggaran anti-dobel, rollover, ambang 80/100, P/L investasi average-cost/oversell/realized/kurs, validasi kepemilikan, jadwal tagihan/proyeksi/cicilan/transaksi berulang, parser impor CSV, split, rate limit, format tanggal, dan kamus bahasa. CI GitHub Actions (`.github/workflows/ci.yml`) menjalankan install, typecheck, tes, dan build dengan `DATABASE_URL` dummy pada push ke `main` dan pull request.
