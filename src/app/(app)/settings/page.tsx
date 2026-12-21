"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { Download, Eye, LogOut, Moon, Sun, Monitor, Trash2, Check } from "lucide-react";
import { useApp } from "@/components/providers";
import { DayPicker } from "@/components/day-picker";

export default function SettingsPage() {
  const router = useRouter();
  const { user, setUser, theme, setTheme, privacyMode, togglePrivacy } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [currency, setCurrency] = useState(user?.currency ?? "IDR");
  const [monthStartDay, setMonthStartDay] = useState(user?.monthStartDay ?? 1);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCurrency(user.currency);
      setMonthStartDay(user.monthStartDay);
    }
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, currency, monthStartDay, theme }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  async function deleteAccount() {
    const ok = confirm(
      "Yakin ingin menghapus akun beserta SELURUH data transaksi, dompet, dan investasi secara permanen?"
    );
    if (!ok) return;
    await fetch("/api/auth/me", { method: "DELETE" });
    setUser(null);
    router.push("/register");
    router.refresh();
  }

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">Pengaturan</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Profil akun, tampilan tema, mode privasi, dan portabilitas data
        </p>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        {/* Profile Form */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Profil & Preferensi</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <div>
              <label className="mb-1 block text-label text-text-2">Email Akun</label>
              <input
                disabled
                value={user?.email ?? ""}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base text-text-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-label text-text-2">Nama</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface px-4 text-base"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-label text-text-2">Mata Uang Utama</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base"
                >
                  <option value="IDR">IDR — Rupiah</option>
                  <option value="USD">USD — Dollar</option>
                  <option value="SGD">SGD — Singapore</option>
                  <option value="MYR">MYR — Ringgit</option>
                </select>
              </div>
              <div>
                <DayPicker
                  value={monthStartDay}
                  onChange={setMonthStartDay}
                  variant="surface"
                  label="Tanggal Awal Bulan"
                />
              </div>
            </div>
            <button
              type="submit"
              className="flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              {saved ? <Check className="size-4" /> : null}
              {saved ? "Tersimpan!" : "Simpan Perubahan"}
            </button>
          </form>
        </section>

        {/* Appearance, Privacy, Export, Danger Zone */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-base font-semibold">Tampilan & Privasi</h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "light", label: "Terang", icon: Sun },
                  { id: "dark", label: "Gelap", icon: Moon },
                  { id: "system", label: "Sistem", icon: Monitor },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`flex h-11 items-center justify-center gap-1.5 rounded-tile text-xs font-semibold transition ${
                      theme === t.id
                        ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                        : "bg-surface text-text-2 md:bg-surface-2"
                    }`}
                  >
                    <Icon className="size-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={togglePrivacy}
              className="mt-3 flex h-12 w-full items-center justify-between rounded-tile bg-surface px-4 text-sm font-medium md:bg-surface-2"
            >
              <span className="flex items-center gap-2">
                <Eye className="size-4 text-accent" />
                Mode Privasi (Sembunyikan Nominal)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  privacyMode ? "bg-accent text-white" : "bg-line text-text-2"
                }`}
              >
                {privacyMode ? "Aktif" : "Nonaktif"}
              </span>
            </button>
          </section>

          <section className="rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-base font-semibold">Ekspor & Akun</h2>
            <div className="space-y-2.5">
              <a
                href="/api/export?format=csv"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface text-sm font-medium md:bg-surface-2"
              >
                <Download className="size-4" /> Ekspor Transaksi (CSV)
              </a>
              <a
                href="/api/export?format=json"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface text-sm font-medium md:bg-surface-2"
              >
                <Download className="size-4" /> Ekspor Seluruh Data (JSON)
              </a>
              <button
                type="button"
                onClick={logout}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
              >
                <LogOut className="size-4" /> Keluar dari Akun
              </button>
              <button
                type="button"
                onClick={deleteAccount}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-negative/10 text-sm font-semibold text-negative hover:bg-negative hover:text-white"
              >
                <Trash2 className="size-4" /> Hapus Akun Permanen
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
