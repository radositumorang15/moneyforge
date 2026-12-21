import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Utang & Piutang — Duitku",
  description: "Catat utang dan piutang beserta pembayarannya.",
};

export default function DebtsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
