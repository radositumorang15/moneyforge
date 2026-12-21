import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Catatan Keuangan — Duitku",
  description: "Jurnal bulanan, rencana belanja, dan evaluasi finansial.",
};

export default function NotesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
