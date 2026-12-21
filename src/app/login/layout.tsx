import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Masuk",
  description: "Masuk ke akun Duitku untuk melihat dompet, anggaran, dan portofolio investasimu.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
