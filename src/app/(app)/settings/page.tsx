"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { Download, Eye, EyeOff, LogOut, Moon, Sun, Monitor, Trash2, Check, Bell, KeyRound } from "lucide-react";
import { useApp } from "@/components/providers";
import { DayPicker } from "@/components/day-picker";

export default function SettingsPage() {
  const router = useRouter();
  const { user, setUser, theme, setTheme, privacyMode, togglePrivacy } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [currency, setCurrency] = useState(user?.currency ?? "IDR");
  const [monthStartDay, setMonthStartDay] = useState(user?.monthStartDay ?? 1);
  const [saved, setSaved] = useState(false);

  // Ganti kata sandi
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Preferensi notifikasi
  const [notifPrefs, setNotifPrefs] = useState({
    budgetAlerts: true,
    billReminders: true,
    weeklySummary: false,
  });
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [notifMessage, setNotifMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCurrency(user.currency);
      setMonthStartDay(user.monthStartDay);
    }
  }, [user]);

  // Muat preferensi notifikasi dari GET /api/auth/me ({ user: { notificationPrefs } })
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const prefs = data?.user?.notificationPrefs ?? data?.notificationPrefs;
        if (prefs) {
          setNotifPrefs({
            budgetAlerts: prefs.budgetAlerts ?? true,
            billReminders: prefs.billReminders ?? true,
            weeklySummary: prefs.weeklySummary ?? false,
          });
        }
      })
      .catch(() => {})
      .finally(() => setNotifLoaded(true));
  }, []);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 8) {
      setPwMessage({ ok: false, text: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ ok: false, text: "Konfirmasi kata sandi baru tidak sama." });
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwMessage({
          ok: false,
          text: data.error || "Gagal mengganti kata sandi. Periksa kata sandi lama kamu.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMessage({ ok: true, text: "Kata sandi berhasil diganti." });
    } catch {
      setPwMessage({ ok: false, text: "Terjadi kesalahan jaringan." });
    } finally {
      setPwSaving(false);
    }
  }

  async function toggleNotif(key: keyof typeof notifPrefs) {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    setNotifMessage(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationPrefs: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json().catch(() => ({}));
      const prefs = data?.user?.notificationPrefs ?? data?.notificationPrefs;
      if (prefs) {
        setNotifPrefs({
          budgetAlerts: prefs.budgetAlerts ?? next.budgetAlerts,
          billReminders: prefs.billReminders ?? next.billReminders,
          weeklySummary: prefs.weeklySummary ?? next.weeklySummary,
        });
      }
      setNotifMessage({ ok: true, text: "Preferensi notifikasi tersimpan." });
    } catch {
      setNotifPrefs(notifPrefs);
      setNotifMessage({ ok: false, text: "Gagal menyimpan preferensi notifikasi." });
    }
  }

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
        <div className="space-y-5 lg:col-span-7">
        {/* Profile Form */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Profil & Preferensi</h2>
          {!user ? (
            <div aria-label="Memuat profil" className="space-y-4">
              <div className="h-12 animate-pulse rounded-tile bg-surface-2" />
              <div className="h-12 animate-pulse rounded-tile bg-surface-2" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="h-12 animate-pulse rounded-tile bg-surface-2" />
                <div className="h-12 animate-pulse rounded-tile bg-surface-2" />
              </div>
              <p className="text-sm text-text-2">Memuat profil…</p>
            </div>
          ) : (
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
                  <option value="USD">USD — Dolar AS</option>
                  <option value="SGD">SGD — Dolar Singapura</option>
                  <option value="MYR">MYR — Ringgit Malaysia</option>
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
          )}
        </section>

        {/* Ganti Kata Sandi + Notifikasi */}
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <KeyRound className="size-5 text-accent" /> Ganti Kata Sandi
            </h2>
            <form onSubmit={changePassword} className="space-y-3.5">
              {(
                [
                  { id: "current-password", label: "Kata sandi lama", value: currentPassword, set: setCurrentPassword, auto: "current-password" },
                  { id: "new-password", label: "Kata sandi baru (minimal 8 karakter)", value: newPassword, set: setNewPassword, auto: "new-password" },
                  { id: "confirm-password", label: "Konfirmasi kata sandi baru", value: confirmPassword, set: setConfirmPassword, auto: "new-password" },
                ] as const
              ).map((f) => (
                <div key={f.id}>
                  <label htmlFor={f.id} className="mb-1 block text-label text-text-2">
                    {f.label}
                  </label>
                  <div className="relative">
                    <input
                      id={f.id}
                      type={showPasswords ? "text" : "password"}
                      required
                      autoComplete={f.auto}
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      className="h-12 w-full rounded-tile border border-line bg-surface px-4 pr-12 text-base focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      aria-label={showPasswords ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-text-2 hover:text-text"
                    >
                      {showPasswords ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>
              ))}
              {pwMessage && (
                <p
                  role="alert"
                  className={`rounded-tile p-3.5 text-sm ${
                    pwMessage.ok ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative"
                  }`}
                >
                  {pwMessage.text}
                </p>
              )}
              <button
                type="submit"
                disabled={pwSaving}
                className="flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {pwSaving ? "Menyimpan..." : "Ganti Kata Sandi"}
              </button>
            </form>
          </section>

          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
              <Bell className="size-5 text-accent" /> Preferensi Notifikasi
            </h2>
            <p className="mb-4 text-sm text-text-2">
              Atur pengingat yang ingin kamu terima di aplikasi.
            </p>
            {!notifLoaded ? (
              <div aria-label="Memuat preferensi notifikasi" className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-[68px] animate-pulse rounded-tile bg-surface-2" />
                ))}
                <p className="text-sm text-text-2">Memuat preferensi notifikasi…</p>
              </div>
            ) : (
            <div className="space-y-2.5">
              {(
                [
                  { key: "budgetAlerts", label: "Peringatan anggaran", desc: "Saat anggaran mencapai 80% dan 100% batas" },
                  { key: "billReminders", label: "Pengingat tagihan", desc: "Menjelang tanggal jatuh tempo tagihan" },
                  { key: "weeklySummary", label: "Ringkasan mingguan", desc: "Rangkuman arus kas setiap minggu" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="switch"
                  aria-checked={notifPrefs[item.key]}
                  disabled={!notifLoaded}
                  onClick={() => toggleNotif(item.key)}
                  className="flex h-auto w-full items-center justify-between gap-3 rounded-tile bg-surface-2 px-4 py-3 text-left disabled:opacity-60"
                >
                  <span>
                    <span className="block text-sm font-medium">{item.label}</span>
                    <span className="block text-caption text-text-2">{item.desc}</span>
                  </span>
                  <span
                    className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                      notifPrefs[item.key] ? "bg-accent" : "bg-line"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${
                        notifPrefs[item.key] ? "left-[22px]" : "left-0.5"
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
            )}
            {notifMessage && (
              <p
                role="alert"
                className={`mt-3 rounded-tile p-3.5 text-sm ${
                  notifMessage.ok ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative"
                }`}
              >
                {notifMessage.text}
              </p>
            )}
          </section>
        </div>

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
