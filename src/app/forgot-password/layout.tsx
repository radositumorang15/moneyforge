import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Lupa Kata Sandi",
  description: "Minta tautan reset kata sandi akun Duitku melalui email.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
