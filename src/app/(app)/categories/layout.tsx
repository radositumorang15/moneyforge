import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kategori — Duitku",
  description: "Kelola kategori pemasukan dan pengeluaran.",
};

export default function CategoriesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
