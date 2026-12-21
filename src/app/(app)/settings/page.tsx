"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { Download, Eye, EyeOff, LogOut, Moon, Sun, Monitor, Trash2, Check, Bell, KeyRound } from "lucide-react";
import { useApp } from "@/components/providers";
import { DayPicker } from "@/components/day-picker";
import { PushSettings } from "@/components/push-settings";
import { CsvImportPanel } from "@/components/csv-import";
import { PinSettings } from "@/components/pin-settings";
import { clearOfflineCaches } from "@/lib/offline-queue";

export default function SettingsPage() {
  const router = useRouter();
  const {
    user, setUser, theme, setTheme, privacyMode, togglePrivacy,
    language, setLanguage, dateFormat, setDateFormat, t,
  } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [currency, setCurrency] = useState(user?.currency ?? "IDR");
  const [monthStartDay, setMonthStartDay] = useState(
    Math.min(28, Math.max(1, user?.monthStartDay ?? 1))
  );
  const [timezone, setTimezone] = useState(user?.timezone ?? "Asia/Jakarta");
  const [verifyMessage, setVerifyMessage] = useState("");
  const [verifySending, setVerifySending] = useState(false);
  const [profileError, setProfileError] = useState("");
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
    monthlySummary: false,
    stalePriceAlerts: true,
    dcaReminders: true,
  });
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [notifMessage, setNotifMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setCurrency(user.currency);
      setMonthStartDay(Math.min(28, Math.max(1, user.monthStartDay)));
      setTimezone(user.timezone ?? "Asia/Jakarta");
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
            monthlySummary: prefs.monthlySummary ?? false,
            stalePriceAlerts: prefs.stalePriceAlerts ?? true,
            dcaReminders: prefs.dcaReminders ?? true,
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
          monthlySummary: prefs.monthlySummary ?? next.monthlySummary,
          stalePriceAlerts: prefs.stalePriceAlerts ?? next.stalePriceAlerts,
          dcaReminders: prefs.dcaReminders ?? next.dcaReminders,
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
    setProfileError("");
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, currency, monthStartDay, timezone, theme, dateFormat, language }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setProfileError(data.error || "Gagal menyimpan profil.");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  async function resendVerification() {
    setVerifySending(true);
    setVerifyMessage("");
    try {
      const res = await fetch("/api/auth/resend-verification", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setVerifyMessage(data?.error || "Gagal mengirim ulang email verifikasi.");
        return;
      }
      if (data?.alreadyVerified) {
        setUser((u) => (u ? { ...u, emailVerified: true } : u));
      }
      setVerifyMessage(data?.message || "Email verifikasi dikirim ulang.");
    } catch {
      setVerifyMessage("Gagal terhubung ke server.");
    } finally {
      setVerifySending(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    await clearOfflineCaches();
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  async function deleteAccount() {
    setDeleteError("");
    if (!deletePassword && user?.hasPassword !== false) {
      setDeleteError("Masukkan kata sandi untuk mengonfirmasi penghapusan akun");
      return;
    }
    const ok = confirm(
      "Yakin ingin menghapus akun beserta SELURUH data transaksi, dompet, dan investasi secara permanen? Tindakan ini tidak dapat dibatalkan."
    );
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setDeleteError(data?.error || `Gagal menghapus akun (server ${res.status}). Akun tidak dihapus.`);
        return;
      }
      setUser(null);
      router.push("/register");
      router.refresh();
    } catch {
      setDeleteError("Terjadi kesalahan jaringan. Akun tidak dihapus.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">{t("settingsTitle")}</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Profil akun, tampilan tema, mode privasi, dan portabilitas data
        </p>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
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
              <div className="mt-2 flex flex-wrap items-center gap-2 text-caption">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    user?.emailVerified
                      ? "bg-positive/10 text-positive"
                      : "bg-warning/15 text-text"
                  }`}
                >
                  {user?.emailVerified ? "Email terverifikasi" : "Email belum terverifikasi"}
                </span>
                {!user?.emailVerified && (
                  <button
                    type="button"
                    onClick={resendVerification}
                    disabled={verifySending}
                    className="font-semibold text-accent hover:underline disabled:opacity-60"
                  >
                    {verifySending ? "Mengirim..." : "Kirim ulang email verifikasi"}
                  </button>
                )}
              </div>
              {verifyMessage && (
                <p className="mt-1.5 text-caption font-medium" role="status">
                  {verifyMessage}
                </p>
              )}
              {!user?.emailVerified && (
                <p className="mt-1 text-caption text-text-2">
                  Akun tetap bisa dipakai sebelum verifikasi. Bila email tidak
                  kunjung tiba, layanan email mungkin belum dikonfigurasi di
                  server.
                </p>
              )}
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
                  label="Tanggal Awal Bulan (1–28)"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-label text-text-2">Zona Waktu</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base"
              >
                {[
                  "Asia/Jakarta",
                  "Asia/Makassar",
                  "Asia/Jayapura",
                  "Asia/Singapore",
                  "Asia/Kuala_Lumpur",
                  "Asia/Tokyo",
                  "Australia/Sydney",
                  "Europe/London",
                  "America/New_York",
                  "America/Los_Angeles",
                  "UTC",
                ]
                  .concat(
                    timezone &&
                      ![
                        "Asia/Jakarta","Asia/Makassar","Asia/Jayapura","Asia/Singapore",
                        "Asia/Kuala_Lumpur","Asia/Tokyo","Australia/Sydney","Europe/London",
                        "America/New_York","America/Los_Angeles","UTC",
                      ].includes(timezone)
                      ? [timezone]
                      : []
                  )
                  .map((tz) => (
                    <option key={tz} value={tz}>
                      {tz.replace("_", " ")}
                    </option>
                  ))}
              </select>
              <p className="mt-1 text-caption text-text-2">
                Tanggal awal bulan & zona waktu dipakai untuk periode anggaran, laporan, dashboard, dan peringatan anggaran.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-label text-text-2">{t("dateFormat")}</label>
                <select
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value as typeof dateFormat)}
                  className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base"
                >
                  <option value="dd MMM yyyy">21 Des 2026 (dd MMM yyyy)</option>
                  <option value="dd/mm/yyyy">21/12/2026 (dd/mm/yyyy)</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-label text-text-2">{t("language")}</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as typeof language)}
                  className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base"
                >
                  <option value="id">Bahasa Indonesia</option>
                  <option value="en">English</option>
                </select>
                <p className="mt-1 text-caption text-text-2">
                  Bahasa berlaku untuk navigasi, judul halaman utama, dan
                  tombol umum; isi detail halaman masih Bahasa Indonesia.
                </p>
              </div>
            </div>
            {profileError && (
              <p className="text-caption font-medium text-negative" role="alert">{profileError}</p>
            )}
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
            {user && user.hasPassword === false && (
              <p className="mb-3 rounded-tile bg-surface-2 p-3.5 text-sm text-text-2">
                Akun ini masuk lewat Google dan belum punya kata sandi lokal.
                Buat kata sandi di bawah (kolom kata sandi lama boleh kosong)
                agar bisa juga masuk dengan email.
              </p>
            )}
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
                      required={!(f.id === "current-password" && user?.hasPassword === false)}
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
                  { key: "weeklySummary", label: "Ringkasan mingguan", desc: "Rangkuman arus kas minggu lalu, dikirim awal minggu" },
                  { key: "monthlySummary", label: "Ringkasan bulanan", desc: "Rangkuman arus kas periode lalu di awal periode baru" },
                  { key: "stalePriceAlerts", label: "Peringatan harga usang", desc: "Saat harga aset lebih dari 7 hari tidak diperbarui" },
                  { key: "dcaReminders", label: "Pengingat setoran rutin (DCA)", desc: "Menjelang dan saat jadwal setoran investasi" },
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

          <PushSettings />
          <PinSettings />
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
                href="/api/export?format=csv-investments"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface text-sm font-medium md:bg-surface-2"
              >
                <Download className="size-4" /> Ekspor Investasi (CSV)
              </a>
              <a
                href="/api/export?format=pdf"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface text-sm font-medium md:bg-surface-2"
              >
                <Download className="size-4" /> Ekspor Laporan Periode Ini (PDF)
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
              {!showDelete ? (
                <button
                  type="button"
                  onClick={() => setShowDelete(true)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-negative/10 text-sm font-semibold text-negative hover:bg-negative hover:text-white"
                >
                  <Trash2 className="size-4" /> Hapus Akun Permanen
                </button>
              ) : (
                <div className="space-y-2 rounded-tile bg-negative/10 p-3">
                  <p className="text-sm font-medium text-negative">
                    Seluruh data akan dihapus permanen.{" "}
                    {user?.hasPassword === false
                      ? "Akun Google ini belum punya kata sandi lokal, jadi konfirmasi cukup dengan tombol di bawah."
                      : "Masukkan kata sandi untuk mengonfirmasi."}
                  </p>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Kata sandi akun"
                    aria-label="Kata sandi untuk menghapus akun"
                    className="h-11 w-full rounded-tile border border-line bg-surface px-4 text-base"
                  />
                  {deleteError && (
                    <p className="text-caption font-medium text-negative" role="alert">
                      {deleteError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => { setShowDelete(false); setDeletePassword(""); setDeleteError(""); }}
                      className="h-11 flex-1 rounded-full bg-surface text-sm font-medium"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={deleteAccount}
                      className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-negative text-sm font-semibold text-white disabled:opacity-60"
                    >
                      <Trash2 className="size-4" />
                      {deleting ? "Menghapus..." : "Ya, Hapus Akun"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-1 text-base font-semibold">Impor Transaksi (CSV)</h2>
            <p className="mb-4 text-caption text-text-2">
              Pindahkan riwayat dari aplikasi lain atau spreadsheet.
            </p>
            <CsvImportPanel />
          </section>
        </div>
      </div>
    </div>
  );
}
