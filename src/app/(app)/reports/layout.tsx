import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Laporan Keuangan",
  description: "Arus kas bulanan, rasio tabungan, dan distribusi pengeluaran.",
};

export default function ReportsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
