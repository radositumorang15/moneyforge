import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Anggaran & Target Tabungan",
  description: "Pantau batas pengeluaran bulanan dan target tabunganmu.",
};

export default function BudgetsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
