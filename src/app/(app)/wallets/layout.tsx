import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dompet — Duitku",
  description: "Kelola rekening bank, dompet digital, tunai, dan kartu kreditmu.",
};

export default function WalletsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
