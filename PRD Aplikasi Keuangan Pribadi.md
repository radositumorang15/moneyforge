# PRD Aplikasi Keuangan Pribadi

Dec 21, 2026 · @Rado

## 1. Ringkasan & Latar Belakang

**Nama kerja:** Duitku (placeholder, bisa diganti). Aplikasi web keuangan pribadi untuk mencatat pemasukan, pengeluaran, catatan transaksi, dan memantau portofolio investasi di satu tempat, dibangun dengan Next.js dan Neon (PostgreSQL serverless).

**Masalah yang diselesaikan**

- Pencatatan keuangan tersebar: spreadsheet, catatan ponsel, dan aplikasi bank, sehingga sulit melihat posisi keuangan secara utuh.
- Aplikasi pencatat yang ada jarang menyatukan arus kas harian dengan investasi (saham, reksa dana, emas, kripto) dalam satu net worth.
- Mencatat transaksi terasa lambat, sehingga pengguna berhenti setelah beberapa minggu.
- Banyak aplikasi tidak mendukung konteks Indonesia: Rupiah, e-wallet (GoPay, OVO, DANA, ShopeePay), QRIS, saham IDX, dan SBN.

**Solusi:** satu aplikasi dengan input transaksi cepat (kurang dari 10 detik), anggaran per kategori, target tabungan, dan modul investasi yang menghitung nilai pasar, untung/rugi, dan alokasi aset secara otomatis.

## 2. Tujuan & Metrik Keberhasilan

**Tujuan produk**

1. Pengguna dapat mencatat satu transaksi dalam kurang dari 10 detik.
2. Pengguna selalu tahu sisa anggaran bulan ini dan net worth terkini.
3. Pengguna dapat memantau investasi (nilai, untung/rugi, alokasi) tanpa spreadsheet terpisah.
4. Data aman, bisa diekspor kapan saja, dan tidak terkunci di aplikasi.

**Metrik keberhasilan (target 3 bulan setelah rilis V1)**

| Metrik | Definisi | Target |
| --- | --- | --- |
| Aktivasi | Pengguna baru yang mencatat 5 transaksi dalam 7 hari | 60% |
| Retensi minggu 4 | Pengguna aktif di minggu ke-4 setelah daftar | 35% |
| Frekuensi pencatatan | Rata-rata transaksi per pengguna aktif per minggu | 10 |
| Waktu input | Median waktu dari buka form sampai simpan | < 10 detik |
| Adopsi anggaran | Pengguna aktif yang punya minimal 1 anggaran | 50% |
| Adopsi investasi | Pengguna aktif yang punya minimal 1 aset | 30% |
| Performa | LCP halaman dashboard di jaringan 4G | < 2,5 detik |

## 3. Target Pengguna & Persona

**Target utama:** pekerja dan mahasiswa usia 20 sampai 40 tahun di Indonesia yang punya penghasilan rutin, memakai e-wallet dan mobile banking, dan mulai berinvestasi.

| Persona | Profil | Kebutuhan utama |
| --- | --- | --- |
| Dina, 24, karyawan baru | Gaji bulanan, sering jajan dan pakai e-wallet | Tahu ke mana uang habis, anggaran per kategori, dana darurat |
| Bima, 28, freelancer | Pemasukan tidak tetap dari beberapa klien | Catat pemasukan per sumber, proyeksi arus kas, pisah uang pribadi dan usaha |
| Rina, 33, investor pemula | Punya saham IDX, reksa dana, dan emas | Net worth gabungan, untung/rugi, alokasi aset, dividen |

**Skenario penggunaan utama:** mencatat pengeluaran setelah makan siang lewat ponsel, mengecek sisa anggaran sebelum belanja, meninjau laporan bulanan di akhir bulan, dan mencatat pembelian saham atau reksa dana setelah transaksi di broker.

## 4. Ruang Lingkup

**Termasuk (MVP sampai V1)**

- Autentikasi, profil, dan pengaturan mata uang (default IDR).
- Dompet/rekening: kas, bank, e-wallet, kartu kredit.
- Transaksi pemasukan, pengeluaran, dan transfer antar dompet, lengkap dengan kategori, tag, catatan, dan lampiran struk.
- Anggaran bulanan, target tabungan, tagihan berulang, dan pencatatan utang/piutang.
- Modul investasi: portofolio, aset, transaksi beli/jual, dividen, harga manual dan otomatis, performa.
- Dashboard, laporan, ekspor/impor CSV, notifikasi.

**Tidak termasuk (saat ini)**

- Koneksi langsung ke rekening bank atau e-wallet (open banking).
- Eksekusi jual/beli saham dari dalam aplikasi.
- Pajak, akuntansi bisnis, dan faktur.
- Aplikasi native iOS/Android (V1 berupa PWA).
- Fitur multi-pengguna untuk keluarga (dipertimbangkan di V2).

**Asumsi**

- Satu pengguna memiliki satu atau lebih dompet dan satu atau lebih portofolio.
- Mata uang utama IDR; aset dalam USD (kripto, saham AS) dikonversi dengan kurs yang disimpan.
- Harga aset diperbarui manual di MVP; harga otomatis dari sumber data pihak ketiga masuk V1.

## 5. Kebutuhan Fungsional: Arus Kas

Prioritas: **P0** wajib di MVP, **P1** di V1, **P2** di V2.

### 5.1 Akun & Onboarding

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-A1 | Daftar dan masuk dengan email + kata sandi, serta Google OAuth | P0 |
| FR-A2 | Verifikasi email dan reset kata sandi | P0 |
| FR-A3 | Onboarding 3 langkah: pilih mata uang, buat dompet pertama, pilih kategori bawaan | P0 |
| FR-A4 | Kunci aplikasi dengan PIN untuk PWA | P1 |
| FR-A5 | Hapus akun beserta seluruh datanya | P0 |

### 5.2 Dompet / Rekening

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-W1 | Buat, ubah, arsipkan dompet dengan tipe: kas, bank, e-wallet, kartu kredit, lainnya | P0 |
| FR-W2 | Saldo awal dan saldo berjalan dihitung dari transaksi | P0 |
| FR-W3 | Dompet bisa dikecualikan dari total saldo (misalnya dana titipan) | P1 |
| FR-W4 | Kartu kredit menampilkan tagihan berjalan, limit, dan tanggal jatuh tempo | P1 |
| FR-W5 | Rekonsiliasi: pengguna memasukkan saldo aktual dan sistem membuat transaksi penyesuaian | P1 |

### 5.3 Transaksi (Pemasukan, Pengeluaran, Transfer)

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-T1 | Tambah transaksi dengan nominal, tipe, kategori, dompet, tanggal, dan catatan | P0 |
| FR-T2 | Transfer antar dompet dicatat sebagai satu transaksi bermitra, tidak dihitung sebagai pemasukan atau pengeluaran | P0 |
| FR-T3 | Ubah, hapus (soft delete), dan duplikasi transaksi | P0 |
| FR-T4 | Input cepat: tombol tambah mengambang, nominal dengan keypad, kategori terakhir dipakai sebagai default | P0 |
| FR-T5 | Daftar transaksi dengan filter (tanggal, tipe, kategori, dompet, tag), pencarian teks, dan pengelompokan per hari | P0 |
| FR-T6 | Pemisahan transaksi (split) ke beberapa kategori | P1 |
| FR-T7 | Transaksi berulang (gaji, langganan) dengan jadwal harian, mingguan, atau bulanan | P1 |
| FR-T8 | Transaksi dengan mata uang asing, disimpan beserta kurs | P2 |

### 5.4 Kategori & Tag

- Kategori bawaan untuk pengeluaran (makan, transportasi, tagihan, belanja, kesehatan, hiburan, pendidikan, donasi) dan pemasukan (gaji, bonus, freelance, hasil investasi, lainnya). **P0**
- Pengguna dapat menambah, mengubah, mengurutkan, dan mengarsipkan kategori, termasuk subkategori satu tingkat, ikon, dan warna. **P0**
- Tag bebas per transaksi untuk pelacakan lintas kategori (misalnya “liburan Bali”). **P1**

### 5.5 Catatan Pengeluaran & Lampiran

- Setiap transaksi punya kolom catatan teks bebas (maksimal 1.000 karakter) dan nama merchant. **P0**
- Lampiran foto struk (JPG/PNG/PDF, maksimal 5 MB, hingga 3 file per transaksi) disimpan di object storage. **P1**
- Catatan keuangan umum di luar transaksi (jurnal bulanan, rencana belanja) dengan judul, isi, dan tanggal, dapat ditautkan ke transaksi. **P1**
- Pencarian teks penuh pada catatan dan merchant. **P1**

## 6. Kebutuhan Fungsional: Perencanaan

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-B1 | Anggaran bulanan per kategori dengan batas nominal; bar kemajuan menampilkan terpakai, sisa, dan persentase | P0 |
| FR-B2 | Peringatan saat pemakaian mencapai 80% dan 100% anggaran | P1 |
| FR-B3 | Anggaran dapat disalin otomatis ke bulan berikutnya, dengan opsi sisa dibawa (rollover) | P1 |
| FR-B4 | Anggaran total bulanan di atas anggaran per kategori | P1 |
| FR-G1 | Target tabungan (dana darurat, liburan, DP rumah) dengan nominal target, tenggat, dan kontribusi tercatat | P1 |
| FR-G2 | Proyeksi pencapaian target berdasarkan kontribusi rata-rata bulanan | P2 |
| FR-R1 | Pengingat tagihan berulang (listrik, internet, cicilan) dengan tanggal jatuh tempo dan status lunas/belum | P1 |
| FR-R2 | Tandai tagihan lunas sekali ketuk dan otomatis membuat transaksi pengeluaran | P1 |
| FR-D1 | Catatan utang dan piutang: pihak, nominal, tenggat, riwayat pembayaran sebagian | P1 |
| FR-D2 | Cicilan (pinjaman, paylater) dengan jadwal angsuran dan sisa pokok | P2 |

**Aturan bisnis**

- Pemakaian anggaran dihitung dari transaksi bertipe pengeluaran pada kategori dan periode terkait; transfer tidak dihitung.
- Pengeluaran kartu kredit dihitung pada tanggal transaksi, sedangkan pelunasan tagihan kartu dicatat sebagai transfer.
- Periode bulan dimulai pada tanggal 1, atau pada tanggal gajian yang dapat diatur pengguna (1 sampai 28).

## 7. Kebutuhan Fungsional: Investasi

Modul ini mencatat kepemilikan dan transaksi investasi untuk memantau nilai dan performa. Aplikasi tidak mengeksekusi order dan tidak memberi rekomendasi investasi.

**Jenis aset yang didukung:** saham (IDX dan global), reksa dana, emas (batangan dan digital), kripto, obligasi/SBN, deposito, dan aset lain yang diinput manual.

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-I1 | Buat satu atau lebih portofolio (misalnya “Saham”, “Jangka panjang”) dengan broker/platform sebagai label | P0 |
| FR-I2 | Katalog aset: tipe, kode (ticker), nama, mata uang, dan sumber harga | P0 |
| FR-I3 | Catat transaksi investasi: beli, jual, dividen/kupon, bagi saham (split), dan biaya (fee, pajak) | P0 |
| FR-I4 | Hitung otomatis jumlah unit, harga rata-rata (average cost), total modal, nilai pasar, dan untung/rugi (nominal dan persen) | P0 |
| FR-I5 | Harga terkini diinput manual per aset | P0 |
| FR-I6 | Harga otomatis harian dari penyedia data pihak ketiga lewat job terjadwal; riwayat harga disimpan | P1 |
| FR-I7 | Alokasi aset dalam grafik donat (per tipe, per aset, per portofolio) | P1 |
| FR-I8 | Grafik nilai portofolio dari waktu ke waktu dan perbandingan modal vs nilai | P1 |
| FR-I9 | Pencatatan dividen dan hasil investasi, otomatis bisa dibuat sebagai transaksi pemasukan di dompet tujuan | P1 |
| FR-I10 | Jual sebagian dengan perhitungan realized gain/loss | P1 |
| FR-I11 | Setoran rutin (DCA) sebagai transaksi investasi berulang dengan pengingat | P2 |
| FR-I12 | Konversi kurs untuk aset USD dan kripto ke IDR | P1 |
| FR-I13 | Net worth: total dompet + nilai investasi − utang | P1 |

**Aturan perhitungan**

- Metode biaya: **average cost** (rata-rata tertimbang) sebagai default; FIFO sebagai opsi di V2.
- Untung/rugi belum terealisasi = nilai pasar − (unit × harga rata-rata).
- Untung/rugi terealisasi = (harga jual − harga rata-rata) × unit terjual − biaya.
- Transaksi beli dapat dihubungkan ke dompet sumber sehingga saldo dompet berkurang secara otomatis (opsional per transaksi).
- Harga yang gagal diperbarui ditandai “usang” bersama tanggal pembaruan terakhir.
- Layar investasi menampilkan catatan bahwa data bersifat informasi dan bukan saran investasi.

## 8. Kebutuhan Fungsional: Dashboard, Laporan & Pengaturan

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-H1 | Dashboard: saldo total, pemasukan vs pengeluaran bulan ini, sisa anggaran, 5 transaksi terakhir, ringkasan investasi | P0 |
| FR-L1 | Laporan pengeluaran per kategori (grafik donat + daftar) dengan filter periode | P0 |
| FR-L2 | Tren pemasukan dan pengeluaran 6 dan 12 bulan (grafik batang/garis) | P1 |
| FR-L3 | Laporan arus kas bulanan: pemasukan, pengeluaran, selisih, rasio tabungan | P1 |
| FR-L4 | Laporan per dompet, per tag, dan per merchant | P1 |
| FR-L5 | Ringkasan akhir bulan otomatis (kategori terbesar, perbandingan bulan lalu) | P2 |
| FR-E1 | Ekspor transaksi dan investasi ke CSV; ekspor laporan ke PDF | P1 |
| FR-E2 | Impor transaksi dari CSV dengan pemetaan kolom dan pratinjau sebelum disimpan | P1 |
| FR-E3 | Ekspor seluruh data pengguna (JSON) untuk portabilitas | P1 |
| FR-N1 | Notifikasi di dalam aplikasi: anggaran hampir habis, tagihan jatuh tempo, harga usang | P1 |
| FR-N2 | Notifikasi push (web push/PWA) dan email ringkasan mingguan | P2 |
| FR-S1 | Pengaturan: mata uang, format tanggal, awal periode bulan, tema terang/gelap, bahasa Indonesia dan Inggris | P0 |
| FR-S2 | Mode privasi untuk menyembunyikan nominal di layar | P1 |

## 9. Alur Pengguna & Navigasi

**Navigasi utama (bottom tab di ponsel, sidebar di desktop):** Beranda, Transaksi, Anggaran, Investasi, Laporan. Pengaturan, dompet, kategori, dan catatan ada di menu profil.

| Rute Next.js | Layar | Isi utama |
| --- | --- | --- |
| `/` | Beranda | Saldo total, ringkasan bulan, anggaran, transaksi terakhir, ringkasan investasi |
| `/transactions` | Transaksi | Daftar, filter, pencarian; tombol tambah |
| `/transactions/new` | Tambah transaksi | Form cepat (sheet di ponsel) |
| `/budgets` | Anggaran | Anggaran per kategori, target tabungan |
| `/investments` | Investasi | Portofolio, daftar aset, alokasi, performa |
| `/investments/[assetId]` | Detail aset | Posisi, riwayat transaksi, grafik harga |
| `/reports` | Laporan | Kategori, tren, arus kas, ekspor |
| `/wallets`, `/categories`, `/notes`, `/bills`, `/debts` | Kelola | CRUD masing-masing modul |
| `/settings` | Pengaturan | Profil, preferensi, impor/ekspor, hapus akun |

**Alur 1: catat pengeluaran (target < 10 detik)**

1. Ketuk tombol tambah di layar mana pun.
2. Masukkan nominal; tipe default Pengeluaran, dompet dan kategori terisi dari pemakaian terakhir.
3. Pilih kategori jika perlu, isi catatan opsional, ketuk Simpan.
4. Saldo dompet dan sisa anggaran langsung diperbarui; jika anggaran melewati 80%, muncul peringatan.

*Diagram: Mencatat pengeluaran selesai dalam empat ketukan (alur pencatatan pengeluaran · 4 langkah, 1 keputusan)*

Peringatan anggaran (FR-B2) dihitung setelah transaksi tersimpan; transfer antar dompet tidak memicu perhitungan anggaran.

**Alur 2: catat pembelian saham**

1. Investasi, lalu Tambah transaksi, lalu pilih Beli.
2. Pilih atau buat aset (ticker, nama), isi jumlah unit, harga per unit, biaya, tanggal.
3. Opsional pilih dompet sumber dana agar saldo berkurang.
4. Posisi, harga rata-rata, dan untung/rugi dihitung ulang otomatis.

**Alur 3: tinjau akhir bulan**

1. Laporan, lalu pilih bulan.
2. Lihat pengeluaran per kategori, perbandingan dengan bulan lalu, dan rasio tabungan.
3. Ekspor PDF atau CSV bila perlu.

## 10. Arsitektur Database (Neon PostgreSQL)

**Prinsip desain**

- Semua tabel milik pengguna memiliki `user_id`; setiap query difilter berdasarkan `user_id` dan dilindungi Row-Level Security (RLS) PostgreSQL sebagai lapis kedua.
- Primary key memakai `uuid` (`gen_random_uuid()`). Waktu disimpan sebagai `timestamptz` dalam UTC; tampilan mengikuti zona waktu pengguna (default Asia/Jakarta).
- Uang disimpan sebagai `numeric(20,2)`, kuantitas dan harga aset sebagai `numeric(28,10)`. Tidak memakai tipe float.
- Saldo dompet tidak disimpan sebagai angka mentah, melainkan dihitung dari `saldo_awal` ditambah transaksi (view `wallet_balances`), sehingga selalu konsisten.
- Penghapusan memakai `deleted_at` (soft delete) untuk transaksi dan investasi; indeks parsial menyaring baris terhapus.
- Skema dikelola dengan Drizzle ORM dan migrasi; setiap lingkungan memakai branch Neon sendiri (`main`, `staging`, branch per pull request).

**Daftar entitas**

| Tabel | Fungsi | Kolom kunci |
| --- | --- | --- |
| `users` | Akun dan preferensi | email, name, currency, timezone, month\_start\_day |
| `auth_accounts`, `sessions` | Autentikasi (Auth.js) | provider, session token |
| `wallets` | Dompet/rekening | type, name, opening\_balance, include\_in\_total, credit\_limit, statement\_day, due\_day |
| `categories` | Kategori pemasukan/pengeluaran | type, name, parent\_id, icon, color |
| `transactions` | Transaksi arus kas | type, amount, wallet\_id, to\_wallet\_id, category\_id, occurred\_at, merchant, note |
| `transaction_splits` | Pemisahan nominal per kategori | transaction\_id, category\_id, amount |
| `tags`, `transaction_tags` | Tag bebas | name; relasi banyak-ke-banyak |
| `attachments` | Lampiran struk | transaction\_id, storage\_key, mime\_type, size\_bytes |
| `notes` | Catatan keuangan bebas | title, body, note\_date, transaction\_id (opsional) |
| `budgets` | Anggaran bulanan | category\_id, period (awal bulan), amount, rollover |
| `goals`, `goal_contributions` | Target tabungan | target\_amount, deadline; kontribusi per target |
| `recurring_rules` | Transaksi/tagihan berulang | template, frequency, next\_run\_at, active |
| `bills` | Tagihan dan status bayar | name, amount, due\_date, paid\_transaction\_id |
| `debts`, `debt_payments` | Utang/piutang | direction, counterparty, principal, due\_date |
| `portfolios` | Portofolio investasi | name, broker, cost\_method |
| `assets` | Katalog aset | type, symbol, name, currency, price\_source |
| `investment_transactions` | Beli, jual, dividen, split, biaya | portfolio\_id, asset\_id, kind, quantity, price, fee, tax, executed\_at, source\_wallet\_id |
| `price_history` | Harga harian aset | asset\_id, price\_date, close\_price, source |
| `fx_rates` | Kurs ke IDR | currency, rate\_date, rate |
| `notifications` | Notifikasi dalam aplikasi | kind, payload, read\_at |
| `audit_log` | Jejak perubahan penting | entity, entity\_id, action, before, after |

*Diagram: Dua tabel transaksi menjadi pusat: arus kas dan investasi (ERD ringkas · 10 entitas utama dari skema Neon)*

Panah menunjuk dari sisi induk (satu) ke sisi anak (banyak). `transactions` dan `investment_transactions` adalah tabel yang paling cepat tumbuh, jadi indeks dan pemantauan performa difokuskan di sana.

**Skema inti (PostgreSQL)**

```sql
create type wallet_type as enum ('cash','bank','ewallet','credit_card','other');
create type txn_type as enum ('income','expense','transfer');
create type asset_type as enum ('stock','mutual_fund','gold','crypto','bond','deposit','other');
create type invest_kind as enum ('buy','sell','dividend','split','fee');

create table users (
  id uuid primary key default gen_random_uuid(),
  email citext unique not null,
  name text,
  currency char(3) not null default 'IDR',
  timezone text not null default 'Asia/Jakarta',
  month_start_day smallint not null default 1 check (month_start_day between 1 and 28),
  created_at timestamptz not null default now()
);

create table wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type wallet_type not null,
  name text not null,
  opening_balance numeric(20,2) not null default 0,
  include_in_total boolean not null default true,
  credit_limit numeric(20,2),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type txn_type not null check (type in ('income','expense')),
  name text not null,
  parent_id uuid references categories(id),
  icon text, color text,
  archived_at timestamptz,
  unique (user_id, type, name)
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type txn_type not null,
  wallet_id uuid not null references wallets(id),
  to_wallet_id uuid references wallets(id),
  category_id uuid references categories(id),
  amount numeric(20,2) not null check (amount > 0),
  occurred_at timestamptz not null,
  merchant text,
  note text check (char_length(note) <= 1000),
  recurring_rule_id uuid,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type = 'transfer') = (to_wallet_id is not null)),
  check (type = 'transfer' or category_id is not null)
);
create index on transactions (user_id, occurred_at desc) where deleted_at is null;
create index on transactions (user_id, category_id, occurred_at) where deleted_at is null;
create index on transactions (wallet_id, occurred_at) where deleted_at is null;
create index on transactions using gin (to_tsvector('simple', coalesce(merchant,'') || ' ' || coalesce(note,'')));

create table budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  category_id uuid references categories(id),
  period date not null,
  amount numeric(20,2) not null check (amount >= 0),
  rollover boolean not null default false,
  unique (user_id, category_id, period)
);

create table portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  broker text,
  cost_method text not null default 'average'
);

create table assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type asset_type not null,
  symbol text not null,
  name text not null,
  currency char(3) not null default 'IDR',
  price_source text not null default 'manual',
  last_price numeric(28,10),
  last_price_at timestamptz,
  unique (user_id, type, symbol)
);

create table investment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  portfolio_id uuid not null references portfolios(id),
  asset_id uuid not null references assets(id),
  kind invest_kind not null,
  quantity numeric(28,10) not null default 0,
  price numeric(28,10) not null default 0,
  fee numeric(20,2) not null default 0,
  tax numeric(20,2) not null default 0,
  fx_rate numeric(20,6) not null default 1,
  source_wallet_id uuid references wallets(id),
  executed_at timestamptz not null,
  note text,
  deleted_at timestamptz
);
create index on investment_transactions (portfolio_id, asset_id, executed_at) where deleted_at is null;

create table price_history (
  asset_id uuid not null references assets(id) on delete cascade,
  price_date date not null,
  close_price numeric(28,10) not null,
  source text not null,
  primary key (asset_id, price_date)
);

create view wallet_balances as
select w.id as wallet_id, w.user_id,
  w.opening_balance
  + coalesce(sum(case when t.type = 'income' and t.wallet_id = w.id then t.amount
                      when t.type = 'expense' and t.wallet_id = w.id then -t.amount
                      when t.type = 'transfer' and t.wallet_id = w.id then -t.amount
                      when t.type = 'transfer' and t.to_wallet_id = w.id then t.amount
                 end), 0) as balance
from wallets w
left join transactions t
  on (t.wallet_id = w.id or t.to_wallet_id = w.id) and t.deleted_at is null
group by w.id;
```

Tabel lain (`tags`, `attachments`, `notes`, `goals`, `recurring_rules`, `bills`, `debts`, `notifications`, `audit_log`, `fx_rates`) mengikuti pola yang sama: `id uuid`, `user_id`, `created_at`, dan kunci asing ke tabel induk.

**Aturan integritas dan RLS**

```sql
alter table transactions enable row level security;
create policy own_rows on transactions
  using (user_id = current_setting('app.user_id')::uuid)
  with check (user_id = current_setting('app.user_id')::uuid);
```

Setiap permintaan server menyetel `app.user_id` dalam transaksi database sebelum menjalankan query. Wallet, kategori, dan aset yang dirujuk harus milik `user_id` yang sama (dicek di service layer dan dengan constraint komposit bila diperlukan).

**Perhitungan posisi investasi (per aset)**

- Unit = jumlah beli − jumlah jual (disesuaikan split).
- Harga rata-rata = total biaya beli (termasuk fee) ÷ total unit beli, diperbarui setiap pembelian baru; penjualan tidak mengubah harga rata-rata.
- Nilai pasar = unit × `assets.last_price` × kurs ke IDR.
- Query dijalankan di database dengan agregasi; hasil ringkas untuk dashboard dapat dicache per pengguna selama 60 detik.

## 11. Kebutuhan Non-Fungsional

| Area | Kebutuhan |
| --- | --- |
| Performa | LCP < 2,5 detik di 4G; respons API median < 300 ms; daftar transaksi memakai pagination kursor (50 baris per halaman) dan virtualisasi |
| Ketersediaan | Target uptime 99,5%; cold start Neon (scale-to-zero) ditangani dengan koneksi pooled dan skeleton UI |
| Skalabilitas | Mendukung 10.000 pengguna dan 5 juta transaksi tanpa perubahan arsitektur; indeks parsial dan agregasi di database |
| Keamanan | HTTPS wajib; kata sandi di-hash dengan Argon2id; cookie sesi `HttpOnly`, `Secure`, `SameSite=Lax`; proteksi CSRF; rate limiting pada login dan API tulis; validasi input dengan Zod di server; RLS di PostgreSQL |
| Privasi | Data hanya milik pengguna; tidak dijual atau dipakai untuk iklan; ekspor dan hapus akun tersedia; patuh pada UU Pelindungan Data Pribadi (UU PDP No. 27 Tahun 2022) |
| Enkripsi | Enkripsi saat transit (TLS) dan saat disimpan (enkripsi bawaan Neon); lampiran di object storage dengan URL bertanda tangan berumur pendek |
| Offline | PWA dengan cache aset; transaksi yang dibuat saat offline disimpan di IndexedDB dan disinkronkan saat online (P1) |
| Aksesibilitas | Target WCAG 2.1 AA: kontras, navigasi keyboard, label form, ukuran target sentuh minimal 44 px |
| Responsif | Mobile-first mulai 360 px; tata letak sidebar di layar ≥ 1024 px |
| Lokalisasi | Bahasa Indonesia (default) dan Inggris; format Rupiah `Rp 1.250.000`; tanggal `21 Des 2026` |
| Observabilitas | Log terstruktur, pelacakan error (Sentry), metrik performa (Vercel Analytics), dan alert untuk error rate dan latensi |
| Backup & pemulihan | Point-in-time recovery Neon (jendela sesuai paket) dan ekspor terjadwal; RPO ≤ 24 jam, RTO ≤ 4 jam |
| Kualitas | Cakupan uji unit ≥ 70% untuk logika perhitungan (saldo, anggaran, average cost); uji end-to-end untuk alur transaksi dan investasi |

## 12. Arsitektur Teknis

**Stack:** Next.js 16 (App Router) + TypeScript, Neon PostgreSQL, Drizzle ORM, Auth.js, Zod, Tailwind CSS + shadcn/ui, Recharts, di-deploy ke Vercel.

*Diagram: Semua akses data lewat server Next.js ke Neon (arsitektur sistem · klien, server Next.js, Neon, layanan pendukung)*

Browser hanya berbicara dengan server Next.js; server yang membuka koneksi pooled ke Neon, menandatangani URL unggah ke object storage, dan menerima pemicu dari Vercel Cron untuk memperbarui harga aset dan kurs.

| Lapisan | Pilihan | Catatan |
| --- | --- | --- |
| Frontend | Next.js App Router, React Server Components, Tailwind, shadcn/ui | PWA dengan service worker untuk cache aset dan antrean offline |
| Data fetching | Server Components untuk bacaan, Server Actions untuk tulisan, TanStack Query untuk interaksi klien | Revalidasi dengan tag cache setelah transaksi berubah |
| Backend | Server Actions dan Route Handlers (runtime Node.js) | Tidak ada layanan terpisah; logika bisnis di folder `src/server/services` |
| Database | Neon PostgreSQL via `@neondatabase/serverless` pada endpoint pooled | `DATABASE_URL` pooled untuk aplikasi, URL langsung untuk migrasi |
| ORM & migrasi | Drizzle ORM dan `drizzle-kit` | Skema bertipe, migrasi SQL tersimpan di repositori |
| Autentikasi | Auth.js (email + kata sandi, Google OAuth), sesi database | Middleware melindungi semua rute kecuali halaman publik |
| Validasi | Zod pada setiap Server Action dan Route Handler | Skema dipakai bersama oleh form dan server |
| Job terjadwal | Vercel Cron memanggil Route Handler harian | Perbarui `price_history`, `fx_rates`, buat transaksi berulang, kirim pengingat tagihan |
| File | Cloudflare R2 atau Vercel Blob dengan URL bertanda tangan | Kunci objek berawalan `user_id/` |
| Email | Resend | Verifikasi, reset kata sandi, ringkasan mingguan |
| Observabilitas | Sentry, Vercel Analytics | Alert error rate dan latensi |
| Pengujian & CI | Vitest, Playwright, GitHub Actions | Branch Neon dibuat per pull request untuk uji migrasi |

**Struktur proyek (ringkas)**

```text
src/
  app/                  # rute App Router: (auth), (app)/transactions, budgets, investments, reports, settings
  components/           # UI bersama dan komponen per fitur
  db/                   # skema Drizzle, klien Neon, seed, migrasi
  server/services/      # logika bisnis: wallets, transactions, budgets, investments, reports
  server/jobs/          # handler Vercel Cron: prices, fx, recurring, reminders
  lib/                  # format Rupiah, tanggal, validasi Zod, util
```

**Pola keamanan akses data:** klien tidak pernah mengakses database langsung. Setiap Server Action memeriksa sesi, memvalidasi input, lalu menjalankan query dalam transaksi database yang menyetel `app.user_id` agar RLS berlaku.

## 13. Roadmap Rilis

| Fase | Cakupan | Kriteria selesai |
| --- | --- | --- |
| **MVP** (kira-kira 6 minggu) | Autentikasi, dompet, kategori, transaksi (pemasukan/pengeluaran/transfer), catatan per transaksi, anggaran per kategori, dashboard dasar, laporan kategori, investasi dasar (portofolio, aset, beli/jual, harga manual, untung/rugi), pengaturan | Alur 1 dan Alur 2 berjalan end-to-end; uji perhitungan saldo dan average cost lulus; deploy ke staging |
| **V1** (kira-kira 6 minggu berikutnya) | Lampiran struk, transaksi berulang, tagihan, target tabungan, utang/piutang, split transaksi, harga otomatis dan kurs, alokasi dan grafik nilai portofolio, dividen, laporan tren, ekspor/impor CSV, PWA offline, notifikasi dalam aplikasi | Metrik aktivasi dan retensi terukur; beta tertutup dengan 30 pengguna |
| **V2** | Notifikasi push dan email, ringkasan otomatis, FIFO, DCA, cicilan, transaksi multi-mata uang, berbagi dengan pasangan/keluarga, kategorisasi otomatis dengan AI | Ditentukan dari umpan balik V1 |

*Diagram: Dua gate memutuskan kapan lanjut dari MVP ke V1 dan V2 (roadmap rilis · 3 fase, 2 gate, tidak berskala)*

Fase tidak berskala; durasi adalah perkiraan awal dan diperbarui setelah MVP selesai.

**Urutan kerja MVP**

1. Setup proyek Next.js, Neon, Drizzle, autentikasi, dan CI.
2. Skema database inti dan migrasi, seed kategori bawaan.
3. CRUD dompet, kategori, transaksi, dan form input cepat.
4. Dashboard dan perhitungan anggaran.
5. Modul investasi: aset, transaksi, posisi, untung/rugi.
6. Laporan dasar, pengaturan, polesan UI, pengujian, dan rilis staging.

## 14. Risiko, Dependensi & Pertanyaan Terbuka

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Pengguna berhenti mencatat karena input terasa lama | Retensi rendah | Form minimal, default cerdas, pintasan, pengingat harian opsional |
| Sumber harga saham IDX dan reksa dana tidak ada API gratis yang stabil | Harga usang | Harga manual sebagai default, adaptor sumber data yang dapat diganti, penanda “usang” |
| Cold start Neon menambah latensi | Pengalaman lambat | Koneksi pooled, driver serverless, skeleton UI, caching ringkasan dashboard |
| Kesalahan perhitungan saldo atau untung/rugi | Hilang kepercayaan | Uji unit untuk semua rumus, view database sebagai sumber tunggal, rekonsiliasi saldo |
| Kebocoran data antar pengguna | Pelanggaran privasi | RLS, filter `user_id` di setiap query, uji otorisasi otomatis |
| Dianggap memberi saran investasi | Risiko regulasi | Penafian di layar investasi, tidak ada rekomendasi beli/jual |
| Biaya Neon dan penyimpanan lampiran membengkak | Biaya operasional | Batas ukuran lampiran, kompresi gambar di klien, pantau penggunaan |

**Dependensi:** Neon (database), Vercel atau host Node lain, object storage (Cloudflare R2 atau Vercel Blob), penyedia email (Resend), penyedia data harga pihak ketiga (V1), Sentry.

**Pertanyaan terbuka**

- [ ] Aplikasi ditujukan untuk pemakaian pribadi saja atau dirilis publik? Ini menentukan kebutuhan multi-pengguna, penagihan, dan kepatuhan.
- [ ] Penyedia data harga mana yang dipakai untuk saham IDX, reksa dana, dan emas?
- [ ] Apakah perlu pencatatan otomatis dari notifikasi atau mutasi (misalnya impor mutasi rekening PDF/CSV) di V1?
- [ ] Model bisnis: gratis, freemium, atau langganan?
- [ ] Apakah investasi di luar IDR (saham AS, kripto) perlu masuk di V1 atau cukup V2?

## 15. Visual Pendukung (Data Contoh)

Grafik berikut menunjukkan isi layar utama dengan data contoh, sebagai acuan desain dan perhitungan. Angka bukan data nyata.

### 15.1 Anggaran vs pemakaian per kategori (layar Anggaran)

*Chart: Belanja melewati anggaran Rp 250.000, kategori lain masih dalam batas (data contoh · anggaran vs pemakaian, Desember 2026)*

Bar kategori memakai warna merah hanya saat pemakaian melewati batas; peringatan 80% dan 100% (FR-B2) muncul sebelum kondisi ini terjadi.

### 15.2 Arus kas 6 bulan (layar Laporan)

*Chart: Pemasukan lebih besar dari pengeluaran setiap bulan, rasio tabungan rata-rata 20% (data contoh · arus kas Juli sampai Desember 2026)*

Rasio tabungan = (pemasukan − pengeluaran) ÷ pemasukan, ditampilkan per bulan dan sebagai rata-rata (FR-L2, FR-L3).

### 15.3 Nilai portofolio vs modal (layar Investasi)

*Chart: Nilai portofolio Rp 75,4 juta, 7,7% di atas modal (data contoh · nilai portofolio vs modal, Juni sampai Desember 2026)*

Jarak antara garis nilai pasar dan garis modal adalah untung/rugi belum terealisasi (FR-I4, FR-I8). Modal naik setiap ada pembelian baru.

### 15.4 Alokasi aset (layar Investasi)

*Chart: Saham dan reksa dana memegang 70% portofolio (data contoh · alokasi aset menurut nilai pasar, Desember 2026)*

Alokasi dihitung dari nilai pasar tiap aset dan dapat dipilah per tipe, per aset, atau per portofolio (FR-I7).
