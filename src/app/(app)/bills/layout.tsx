import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tagihan",
  description: "Tagihan berulang dan pengingat jatuh tempo.",
};

export default function BillsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
