import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tagihan — Duitku",
  description: "Tagihan berulang dan pengingat jatuh tempo.",
};

export default function BillsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
