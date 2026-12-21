import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Transaksi — Duitku",
  description: "Riwayat pemasukan, pengeluaran, dan transfer antar dompet.",
};

export default function TransactionsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
