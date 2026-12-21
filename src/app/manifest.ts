import type { MetadataRoute } from "next";

/** Manifest PWA MoneyForge/Duitku (dapat dipasang di layar utama). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Duitku — MoneyForge Keuangan Pribadi",
    short_name: "Duitku",
    description:
      "Catat pemasukan, pengeluaran, anggaran, dan pantau portofolio investasi pribadi. Bisa dipasang sebagai aplikasi dan mencatat transaksi saat offline.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "id",
    dir: "ltr",
    background_color: "#F7F7F8",
    theme_color: "#E2541B",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      {
        name: "Transaksi",
        short_name: "Transaksi",
        url: "/transactions",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Laporan",
        short_name: "Laporan",
        url: "/reports",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
