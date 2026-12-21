import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Investasi — Duitku",
  description: "Pantau portofolio saham, reksa dana, emas, dan aset lainnya.",
};

export default function InvestmentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
