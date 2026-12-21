# DESIGN.md — Duitku (Aplikasi Keuangan Pribadi)

Sistem desain untuk web app keuangan berbasis **Next.js + Tailwind CSS**. Arah visual: hero gradien merah-oranye yang hangat, lembar putih bersudut sangat bulat di atasnya, aksen hitam pekat, dan kaca buram (glass) untuk chip dan tombol sekunder. Mobile-first, lalu berkembang ke tablet dan desktop.

Nama "Duitku" hanyalah placeholder.

---

## 1. Prinsip

1. **Angka adalah bintang.** Saldo dan nominal selalu paling besar, semibold, dengan angka tabular.
2. **Dua lapisan.** Lapisan atas = gradien hangat untuk ringkasan dan grafik. Lapisan bawah = lembar putih (sheet) untuk daftar dan detail.
3. **Hitam untuk fokus.** Satu elemen hitam per layar: ikon navigasi aktif, tooltip grafik, atau kartu.
4. **Kaca untuk kontrol sekunder.** Chip, tab segmen, dan tombol di atas gradien memakai putih transparan + blur.
5. **Sudut besar, jarak lega.** Lembar 32px, kartu 24px, tile 20px, kontrol pil penuh.

---

## 2. Warna

### 2.1 Palet merek (ember)

| Token | Hex | Pemakaian |
| --- | --- | --- |
| `ember-950` | `#2A0605` | Latar gelap terdalam, mode gelap |
| `ember-900` | `#4A0A07` | Ujung atas gradien (mode gelap) |
| `ember-800` | `#7C0D0A` | Ujung atas gradien hero |
| `ember-700` | `#A81D0D` | Teks kecil di atas gradien (kontras aman) |
| `ember-600` | `#C9300F` | Tengah gradien, tombol bahaya lembut |
| `ember-500` | `#E2541B` | **Primer**: aksen, grafik di latar putih, tautan |
| `ember-400` | `#F0772E` | Hover, desimal angka di atas gradien |
| `ember-300` | `#F7A058` | Dasar gradien, area grafik |
| `ember-200` | `#FBC896` | Cahaya bawah gradien |
| `ember-100` | `#FDE3C8` | Latar chip lembut di lembar putih |
| `ember-50` | `#FFF4EA` | Latar hover item daftar |

### 2.2 Netral

| Token | Hex | Pemakaian |
| --- | --- | --- |
| `ink` | `#0A0A0A` | Hitam aksen: nav aktif, tooltip, kartu |
| `neutral-900` | `#141414` | Teks utama di lembar putih |
| `neutral-700` | `#3D3D42` | Teks sekunder kuat |
| `neutral-500` | `#737378` | Teks sekunder, label |
| `neutral-400` | `#A3A3A8` | Placeholder, ikon nonaktif |
| `neutral-200` | `#E5E5E7` | Garis pemisah |
| `neutral-100` | `#F1F1F2` | Latar tile kategori, bilah nav |
| `neutral-50` | `#F7F7F8` | Latar halaman di desktop |
| `white` | `#FFFFFF` | Lembar, kartu |

### 2.3 Semantik

| Token | Hex | Arti |
| --- | --- | --- |
| `positive` | `#1E9E5A` | Turun dari bulan lalu (pengeluaran), naik (pemasukan, untung) |
| `negative` | `#E03131` | Naik dari bulan lalu (pengeluaran), rugi, melewati anggaran |
| `warning` | `#F5A524` | Anggaran 80% sampai 100% |
| `info` | `#2F6FEB` | Informasi netral |

Aturan arah: untuk **pengeluaran**, panah naik berwarna `negative` dan panah turun `positive`. Untuk **pemasukan dan investasi**, kebalikannya.

### 2.4 Warna kategori (grafik donat, tile)

`ember-500`, `#2F6FEB`, `#1E9E5A`, `#7A4DE8`, `#F5A524`, `#14A3B8`, `#E0457B`, `#737378`. Kategori yang sama selalu memakai warna yang sama di seluruh aplikasi.

### 2.5 Token semantik (CSS variables)

| Variabel | Terang | Gelap |
| --- | --- | --- |
| `--page` | `#F7F7F8` | `#0A0A0A` |
| `--surface` | `#FFFFFF` | `#151515` |
| `--surface-2` | `#F1F1F2` | `#1F1F1F` |
| `--line` | `#E5E5E7` | `#2A2A2D` |
| `--text` | `#141414` | `#F5F5F6` |
| `--text-2` | `#737378` | `#A3A3A8` |
| `--accent` | `#E2541B` | `#F0772E` |
| `--on-ink` | `#FFFFFF` | `#0A0A0A` |

---

## 3. Gradien, kaca, elevasi

**Gradien hero** (selalu miring ke kanan-bawah, tidak pernah rata):

```
linear-gradient(165deg, #7C0D0A 0%, #B8260F 32%, #E2541B 68%, #F5A25D 100%)
```

**Cahaya dasar** (di atas gradien, dekat lembar putih):

```
radial-gradient(70% 45% at 50% 100%, rgba(255,214,170,.55), transparent 70%)
```

**Kaca (glass):** `bg-white/15 backdrop-blur-md ring-1 ring-white/25`. Aktif: `bg-white/25`. Kontras teks putih di atas kaca harus dicek (lihat bagian 10).

**Bayangan**

| Token | Nilai | Dipakai pada |
| --- | --- | --- |
| `shadow-sheet` | `0 -8px 40px rgba(0,0,0,.14)` | Tepi atas lembar putih |
| `shadow-float` | `0 12px 32px rgba(0,0,0,.18)` | Bilah navigasi mengambang |
| `shadow-card` | `0 1px 2px rgba(0,0,0,.05), 0 8px 24px rgba(0,0,0,.06)` | Kartu di desktop |
| `shadow-tooltip` | `0 8px 24px rgba(0,0,0,.35)` | Tooltip grafik |

---

## 4. Tipografi

**Font:** Inter (variabel) untuk semua teks, dimuat dengan `next/font/google`. Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Angka memakai `font-variant-numeric: tabular-nums` dan fitur `"ss01", "cv11"` bila tersedia.

| Peran | Mobile | Desktop (lg+) | Bobot | Letter-spacing |
| --- | --- | --- | --- | --- |
| `display` (judul onboarding) | 44/48 | 64/68 | 500 | -0.03em |
| `balance` (saldo besar) | 40/44 | 56/60 | 600 | -0.03em |
| `h1` | 28/32 | 32/38 | 600 | -0.02em |
| `h2` | 20/26 | 22/28 | 600 | -0.01em |
| `body` | 15/22 | 16/24 | 400 | 0 |
| `label` | 13/18 | 13/18 | 500 | 0 |
| `caption` | 12/16 | 12/16 | 400 | 0.01em |
| `amount-row` (nominal di daftar) | 16/22 | 16/22 | 600 | 0 |

**Aturan angka uang**

- Rupiah tidak memiliki desimal. Redupkan **awalan "Rp"** (opasitas 55%) dan biarkan digitnya pekat: `Rp 12.640.000`.
- Untuk mata uang dengan desimal (USD, kripto), redupkan **desimalnya**, seperti pada referensi: `$1,842.56` dengan `.56` berwarna `ember-400` di atas gradien atau `neutral-400` di atas putih.
- Nominal negatif memakai tanda minus `-` di depan, bukan tanda kurung. Warna merah hanya untuk selisih dan peringatan, bukan untuk setiap pengeluaran di daftar.
- Teks "Tampilkan semua" dan tautan kecil memakai `neutral-500`, bobot 500.

---

## 5. Spasi, radius, ukuran

Basis 4px. Gutter halaman: `16px` (mobile), `24px` (md), `32px` (lg+).

| Token | Nilai | Pemakaian |
| --- | --- | --- |
| `rounded-sheet` | `2rem` (32px) | Lembar putih, hero |
| `rounded-card` | `1.5rem` (24px) | Kartu di desktop |
| `rounded-tile` | `1.25rem` (20px) | Tile kategori, item |
| `rounded-full` | `9999px` | Tombol, chip, tab, nav |

| Ukuran | Nilai |
| --- | --- |
| Target sentuh minimum | 44 x 44px |
| Tinggi tombol utama | 52px (mobile), 48px (desktop) |
| Tinggi tab segmen | 48px |
| Bilah nav bawah | 64px, ikon aktif lingkaran 48px |
| Ikon | 20px (24px untuk nav), stroke 1.75, gaya outline (Lucide) |
| Avatar | 40px |

---

## 6. Gerak

- Durasi: 150ms (hover, tekan), 250ms (tab, chip), 400ms (lembar, tooltip).
- Easing: `cubic-bezier(0.22, 1, 0.36, 1)`.
- Angka saldo menghitung naik 600ms saat pertama dimuat (sekali).
- Garis grafik tergambar 700ms dari kiri ke kanan.
- Tekan tombol: `active:scale-[0.98]`.
- Hormati `prefers-reduced-motion`: matikan hitung naik dan gambar garis, sisakan perubahan warna.

---

## 7. Setup Tailwind CSS (v4, bawaan Next.js)

### 7.1 `app/layout.tsx`

```tsx
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F7F8" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-dvh bg-page text-text antialiased">{children}</body>
    </html>
  );
}
```

### 7.2 `app/globals.css`

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

/* Token semantik: terang di :root, gelap di .dark */
:root {
  --page: #f7f7f8;
  --surface: #ffffff;
  --surface-2: #f1f1f2;
  --line: #e5e5e7;
  --text: #141414;
  --text-2: #737378;
  --accent: #e2541b;
  --on-ink: #ffffff;
}
.dark {
  --page: #0a0a0a;
  --surface: #151515;
  --surface-2: #1f1f1f;
  --line: #2a2a2d;
  --text: #f5f5f6;
  --text-2: #a3a3a8;
  --accent: #f0772e;
  --on-ink: #0a0a0a;
}

@theme {
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;

  /* Breakpoint (tambahan xs untuk ponsel kecil dan 3xl untuk layar lebar) */
  --breakpoint-xs: 23.4375rem;  /* 375px */
  --breakpoint-sm: 40rem;       /* 640px */
  --breakpoint-md: 48rem;       /* 768px */
  --breakpoint-lg: 64rem;       /* 1024px */
  --breakpoint-xl: 80rem;       /* 1280px */
  --breakpoint-2xl: 96rem;      /* 1536px */
  --breakpoint-3xl: 120rem;     /* 1920px */

  /* Warna merek */
  --color-ember-50: #fff4ea;
  --color-ember-100: #fde3c8;
  --color-ember-200: #fbc896;
  --color-ember-300: #f7a058;
  --color-ember-400: #f0772e;
  --color-ember-500: #e2541b;
  --color-ember-600: #c9300f;
  --color-ember-700: #a81d0d;
  --color-ember-800: #7c0d0a;
  --color-ember-900: #4a0a07;
  --color-ember-950: #2a0605;
  --color-ink: #0a0a0a;

  /* Semantik */
  --color-positive: #1e9e5a;
  --color-negative: #e03131;
  --color-warning: #f5a524;
  --color-info: #2f6feb;

  /* Radius */
  --radius-tile: 1.25rem;
  --radius-card: 1.5rem;
  --radius-sheet: 2rem;

  /* Bayangan */
  --shadow-sheet: 0 -8px 40px rgba(0, 0, 0, 0.14);
  --shadow-float: 0 12px 32px rgba(0, 0, 0, 0.18);
  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.06);
  --shadow-tooltip: 0 8px 24px rgba(0, 0, 0, 0.35);

  /* Skala teks */
  --text-display: 2.75rem;
  --text-display--line-height: 3rem;
  --text-display--letter-spacing: -0.03em;
  --text-balance: 2.5rem;
  --text-balance--line-height: 2.75rem;
  --text-balance--letter-spacing: -0.03em;
  --text-caption: 0.75rem;
  --text-caption--line-height: 1rem;

  --ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1);
}

/* Warna semantik sebagai utility: bg-page, bg-surface, text-text, text-text-2, border-line */
@theme inline {
  --color-page: var(--page);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-line: var(--line);
  --color-text: var(--text);
  --color-text-2: var(--text-2);
  --color-accent: var(--accent);
  --color-on-ink: var(--on-ink);
}

@utility bg-hero {
  background-image:
    radial-gradient(70% 45% at 50% 100%, rgb(255 214 170 / 0.55), transparent 70%),
    linear-gradient(165deg, #7c0d0a 0%, #b8260f 32%, #e2541b 68%, #f5a25d 100%);
}
.dark .bg-hero {
  background-image:
    radial-gradient(70% 45% at 50% 100%, rgb(240 119 46 / 0.4), transparent 70%),
    linear-gradient(165deg, #2a0605 0%, #7c0d0a 35%, #c9300f 72%, #e2541b 100%);
}

@utility glass {
  background-color: rgb(255 255 255 / 0.15);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25);
}

@utility tabular {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum", "ss01", "cv11";
}

@utility pt-safe { padding-top: env(safe-area-inset-top); }
@utility pb-safe { padding-bottom: env(safe-area-inset-bottom); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

### 7.3 Bila proyek masih memakai Tailwind v3 (`tailwind.config.ts`)

```ts
import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    screens: { xs: "375px", sm: "640px", md: "768px", lg: "1024px", xl: "1280px", "2xl": "1536px", "3xl": "1920px" },
    extend: {
      fontFamily: { sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"] },
      colors: {
        ember: { 50: "#FFF4EA", 100: "#FDE3C8", 200: "#FBC896", 300: "#F7A058", 400: "#F0772E", 500: "#E2541B", 600: "#C9300F", 700: "#A81D0D", 800: "#7C0D0A", 900: "#4A0A07", 950: "#2A0605" },
        ink: "#0A0A0A",
        positive: "#1E9E5A", negative: "#E03131", warning: "#F5A524", info: "#2F6FEB",
        page: "var(--page)", surface: "var(--surface)", "surface-2": "var(--surface-2)",
        line: "var(--line)", text: "var(--text)", "text-2": "var(--text-2)", accent: "var(--accent)",
      },
      borderRadius: { tile: "1.25rem", card: "1.5rem", sheet: "2rem" },
      boxShadow: {
        sheet: "0 -8px 40px rgba(0,0,0,.14)", float: "0 12px 32px rgba(0,0,0,.18)",
        card: "0 1px 2px rgba(0,0,0,.05), 0 8px 24px rgba(0,0,0,.06)", tooltip: "0 8px 24px rgba(0,0,0,.35)",
      },
      backgroundImage: {
        hero: "radial-gradient(70% 45% at 50% 100%, rgb(255 214 170 / .55), transparent 70%), linear-gradient(165deg,#7C0D0A 0%,#B8260F 32%,#E2541B 68%,#F5A25D 100%)",
      },
      transitionTimingFunction: { soft: "cubic-bezier(0.22,1,0.36,1)" },
    },
  },
} satisfies Config;
```

Di v3, utility `glass`, `tabular`, `pt-safe`, dan `pb-safe` ditulis dengan `@layer utilities` di `globals.css`.

---

## 8. Komponen (resep Tailwind)

### 8.1 Hero saldo

```tsx
<section className="relative isolate overflow-hidden bg-hero text-white rounded-b-sheet
  px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-8
  md:rounded-sheet md:p-8 lg:p-10">
  {/* tab segmen, saldo, chip delta, grafik */}
</section>
```

### 8.2 Tab segmen (Pemasukan / Pengeluaran)

```tsx
<div role="tablist" className="glass flex rounded-full p-1">
  <button role="tab" aria-selected={active === "in"}
    className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-sm font-medium
    text-white/80 transition duration-250 ease-soft aria-selected:bg-white/25 aria-selected:text-white">
    Pemasukan
  </button>
  <button role="tab" /* ...sama */>Pengeluaran</button>
</div>
```

### 8.3 Saldo dengan angka redup

```tsx
export function Money({ value, className = "" }: { value: number; className?: string }) {
  const digits = Math.round(value).toLocaleString("id-ID");
  return (
    <span className={`tabular font-semibold tracking-[-0.03em] ${className}`}>
      <span className="opacity-55">Rp </span>
      {digits}
    </span>
  );
}
// Pemakaian: <Money value={12640000} className="text-balance lg:text-6xl" />
```

### 8.4 Chip delta

```tsx
<span className="glass inline-flex h-7 items-center gap-1 rounded-full px-3 text-caption font-medium text-white">
  <ArrowUpRight className="size-3.5" /> 2,46% bulan ini
</span>
```

Di atas putih: `bg-negative/10 text-negative` atau `bg-positive/10 text-positive`.

### 8.5 Tombol

| Varian | Kelas |
| --- | --- |
| Utama (putih, di atas gradien) | `h-[52px] rounded-full bg-white px-6 text-sm font-semibold text-ink active:scale-[0.98]` |
| Kaca (di atas gradien) | `glass h-[52px] rounded-full px-6 text-sm font-medium text-white` |
| Hitam (di atas putih) | `h-12 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink dark:bg-white` |
| Ikon bulat | `grid size-12 place-items-center rounded-full bg-white/90 text-ink` |
| Bahaya | `h-12 rounded-full bg-negative px-6 text-sm font-semibold text-white` |

Fokus selalu terlihat: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`.

### 8.6 Lembar putih (daftar transaksi)

```tsx
<section className="relative -mt-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet
  md:mt-0 md:rounded-card md:p-6 md:shadow-card md:pb-6">
  <header className="mb-3 flex items-center justify-between">
    <h2 className="text-xl font-semibold tracking-[-0.01em]">Transaksi terakhir</h2>
    <a className="text-sm font-medium text-text-2">Lihat semua</a>
  </header>
  {/* baris transaksi */}
</section>
```

Baris transaksi: `grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3 min-h-14`. Ikon di lingkaran `size-10 rounded-full bg-surface-2`, judul `font-medium`, sub `text-caption text-text-2`, nominal `tabular font-semibold`.

### 8.7 Tile kategori

```tsx
<div className="rounded-tile bg-surface-2 p-4 min-h-28">
  <div className="flex items-center justify-between text-label text-text-2">
    Makan <UtensilsCrossed className="size-5" />
  </div>
  <p className="mt-3 text-xl font-semibold tabular">Rp 1.850.000</p>
  <p className="mt-1 text-caption text-negative">↗ 2,46% dari bulan lalu</p>
</div>
```

Grid: `grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4`.

### 8.8 Navigasi bawah mengambang (mobile)

```tsx
<nav aria-label="Menu utama"
  className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40
  mx-auto flex h-16 max-w-md items-center justify-between rounded-full
  bg-neutral-100/90 px-2 shadow-float backdrop-blur-xl md:hidden dark:bg-white/10">
  <a aria-current="page"
     className="grid size-12 place-items-center rounded-full bg-ink text-white dark:bg-white dark:text-ink">
    <PieChart className="size-6" />
  </a>
  {/* 4 ikon lain: size-12, text-neutral-500 */}
</nav>
```

Urutan: Beranda, Transaksi, Laporan, Anggaran, Investasi. Item aktif berupa lingkaran hitam, posisinya mengikuti halaman (tidak selalu di tengah).

### 8.9 Tooltip grafik

`rounded-2xl bg-ink px-4 py-3 text-white shadow-tooltip`. Baris 1: nominal `text-lg font-semibold` + badge `rounded-full bg-white px-2 text-caption font-semibold text-ink`. Baris 2: periode `text-caption text-white/70`. Panah kecil menunjuk titik data.

### 8.10 Grafik

- Di atas gradien: garis `stroke-white/80` 2px, area `linear-gradient(white 35% → 0%)`, sumbu `text-white/70 text-caption`.
- Di atas putih: garis `ember-500`, area `ember-500` 20% → 0%, grid `--line`.
- Titik aktif: lingkaran 10px putih dengan ring hitam 2px.
- Tinggi: 180px (mobile), 240px (md), 280px (lg+).

### 8.11 Form

Input: `h-12 w-full rounded-tile border border-line bg-surface px-4 text-base focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15`. Ukuran font input minimal 16px agar iOS tidak melakukan zoom otomatis. Label di atas input, `text-label text-text-2`. Pesan galat: `text-caption text-negative`.

### 8.12 Layar onboarding

Latar `bg-hero` penuh `min-h-dvh`, judul `text-display font-medium` putih dengan `text-balance`, tombol bawah: pil putih "Mulai" + tombol bulat panah. Ilustrasi (kartu atau koin 3D) di tengah dengan `object-contain` dan tinggi `min-h-0 flex-1`.

---

## 9. Layout dan responsif

Pendekatan: **mobile-first**. Kelas tanpa awalan berlaku untuk ponsel; tambahkan `xs:`, `sm:`, `md:`, `lg:`, `xl:`, `2xl:`, `3xl:` untuk melebar. Semua tinggi layar memakai `dvh`, bukan `vh`.

### 9.1 Breakpoint dan perangkat

| Rentang | Perangkat umum | Navigasi | Kolom konten | Gutter |
| --- | --- | --- | --- | --- |
| < 375px | Ponsel kecil, layar lipat tertutup | Bawah mengambang | 1 | 16px |
| 375 sampai 639px | Ponsel | Bawah mengambang | 1 (hero atas, lembar bawah) | 16px |
| 640 sampai 767px | Ponsel besar, landscape ponsel | Bawah mengambang, `max-w-md` | 1, kategori 3 kolom | 24px |
| 768 sampai 1023px | Tablet portrait, layar lipat terbuka | Rel samping ikon (kiri, 72px) | 2: hero + kategori, lalu daftar | 24px |
| 1024 sampai 1279px | Tablet landscape, laptop kecil | Sidebar ikon + label (240px) | 2: kiri 8/12, kanan 4/12 | 32px |
| 1280 sampai 1535px | Laptop, desktop | Sidebar 240px | 3 zona: hero, kategori, panel kanan | 32px |
| 1536 sampai 1919px | Monitor besar | Sidebar 264px | Seperti `xl`, konten maksimum 1440px | 40px |
| >= 1920px | Ultrawide, TV | Sidebar 264px | Konten dipusatkan `max-w-[1600px]` | 48px |

### 9.2 Kerangka halaman

```tsx
<div className="min-h-dvh md:grid md:grid-cols-[72px_1fr] lg:grid-cols-[240px_1fr] 2xl:grid-cols-[264px_1fr]">
  <Sidebar className="hidden md:flex" />   {/* sticky top-0 h-dvh */}
  <main className="mx-auto w-full max-w-[1440px] 3xl:max-w-[1600px] md:px-6 lg:px-8 2xl:px-10">
    <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
      <HeroBalance className="lg:col-span-8" />
      <RecentTransactions className="lg:col-span-4 lg:row-span-2" />
      <Categories className="lg:col-span-8" />
    </div>
  </main>
  <BottomNav className="md:hidden" />
</div>
```

### 9.3 Perilaku per perangkat

- **Ponsel portrait:** hero memenuhi lebar dan menyatu dengan sisi atas layar (`rounded-b-sheet`), lembar putih naik menimpa hero 24px. Isi lembar diberi `pb-32` agar tidak tertutup navigasi bawah.
- **Ponsel landscape (tinggi < 500px):** sembunyikan navigasi bawah, tampilkan rel samping ikon; hero tinggi grafik 140px. Gunakan varian `max-h-[500px]:` lewat `@custom-variant short (@media (max-height: 500px));`.
- **Layar lipat terbuka (sekitar 600 sampai 900px):** perlakukan seperti `md`; hindari elemen penting tepat di lipatan tengah dengan `padding-inline` simetris.
- **Tablet:** hero dan grafik di kiri (8 kolom), tile kategori 3 kolom di bawahnya, daftar transaksi menjadi panel kanan pada `lg`.
- **Desktop:** sidebar kiri dengan logo, 5 menu, dan tombol "Tambah transaksi" hitam di bawah. Tombol tambah mengambang (FAB) hanya di mobile. Tooltip grafik bereaksi pada hover; di layar sentuh pada tap.
- **Ultrawide:** konten dipusatkan, latar `bg-page` mengisi sisa; jangan memperlebar kolom di atas 1600px.

### 9.4 Aturan lintas perangkat

1. Tidak ada scroll horizontal pada `body`. Tabel lebar (investasi) dibungkus `overflow-x-auto` dengan `min-w-[640px]` pada tabelnya.
2. Gunakan `min-w-0` pada anak flex/grid yang berisi teks panjang; nominal memakai `truncate` hanya bila ada tooltip penuh.
3. Safe area: `viewport-fit=cover`, nav bawah memakai `env(safe-area-inset-bottom)`, hero memakai `env(safe-area-inset-top)`, sisi kiri/kanan memakai `env(safe-area-inset-left/right)` pada landscape.
4. Zoom teks sistem sampai 200% tidak boleh memotong konten: pakai `rem`, hindari tinggi tetap pada elemen berisi teks (gunakan `min-h-*`).
5. Gambar dan kartu 3D memakai `next/image` dengan `sizes` yang sesuai dan `aspect-ratio` tetap untuk mencegah pergeseran tata letak.
6. Input pointer: `hover:` hanya aktif lewat `@media (hover: hover)`; Tailwind v4 sudah melakukannya secara bawaan.
7. Container query untuk komponen yang dipakai di banyak lebar (tile kategori, kartu portofolio): `@container` pada pembungkus, `@sm:` `@md:` pada isi.

### 9.5 Grid kategori dan investasi

| Lebar | Tile kategori | Kartu portofolio | Tabel aset |
| --- | --- | --- | --- |
| < 640px | 2 kolom | 1 kolom, kartu bertumpuk | Daftar kartu (bukan tabel) |
| 640 sampai 1023px | 3 kolom | 2 kolom | Tabel, geser horizontal |
| >= 1024px | 4 kolom | 3 kolom | Tabel penuh |

---

## 10. Aksesibilitas

- Kontras teks normal minimal 4,5:1, teks besar (>= 18px atau 14px tebal) minimal 3:1. Putih di atas `ember-500` hanya 3,6:1, sehingga **teks kecil putih tidak boleh berada di area oranye terang**. Letakkan teks kecil di area `ember-700` ke atas, atau beri lapisan `bg-black/15` di bawahnya. Angka saldo besar (>= 40px) aman.
- Jangan membedakan naik/turun hanya dengan warna; selalu sertakan panah dan teks.
- Semua kontrol dapat dijangkau keyboard, urutan fokus mengikuti urutan visual, cincin fokus 2px `accent`.
- Tab segmen memakai `role="tablist"`, `role="tab"`, `aria-selected`; nav memakai `aria-current="page"`.
- Grafik memiliki `role="img"` dan ringkasan teks (`aria-label`), serta tabel data alternatif yang dapat dibuka.
- `lang="id"` pada `<html>`; format tanggal `21 Des 2026`, mata uang `Rp 1.250.000`.
- Mode privasi (sembunyikan nominal) mengganti angka dengan `••••••` dan `aria-label="Nominal disembunyikan"`.

---

## 11. Mode gelap

- Aktif lewat kelas `.dark` pada `<html>`, mengikuti `prefers-color-scheme` pada kunjungan pertama, dan dapat diubah di Pengaturan (Terang, Gelap, Sistem).
- Gradien hero tetap hangat tetapi lebih gelap (`ember-950` ke `ember-500`).
- Lembar putih menjadi `--surface` `#151515`; tombol hitam menjadi putih dengan teks hitam; tooltip tetap hitam dengan ring `white/15`.
- Bayangan diganti garis `--line`, karena bayangan tidak terlihat di latar gelap.

---

## 12. Daftar periksa QA

- [ ] Diuji pada lebar 360, 390, 430, 600, 768, 820, 1024, 1280, 1440, 1920, dan 2560px.
- [ ] Ponsel landscape, tablet landscape, layar lipat (terbuka dan tertutup) tidak memotong konten.
- [ ] Notch dan indikator beranda iOS tidak menutupi nav atau tombol.
- [ ] Zoom teks 200% dan zoom browser 400% tetap dapat dipakai.
- [ ] Terang, gelap, dan `prefers-reduced-motion` diuji.
- [ ] LCP dashboard di bawah 2,5 detik pada 4G; font dimuat dengan `display: swap`.
- [ ] Semua target sentuh minimal 44px dan tidak saling berhimpitan.
- [ ] Angka uang memakai tabular figures dan tidak melompat saat berubah.
