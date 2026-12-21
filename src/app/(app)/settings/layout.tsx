import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pengaturan — Duitku",
  description: "Profil akun, kata sandi, notifikasi, tema, dan privasi.",
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
