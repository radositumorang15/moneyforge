import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Daftar",
  description: "Daftar akun Duitku gratis untuk mencatat transaksi, anggaran, dan investasi pribadi.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
