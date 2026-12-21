"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  Wallet,
  ArrowLeftRight,
  PieChart,
  Target,
  TrendingUp,
  Plus,
  CreditCard,
  Receipt,
  BookOpen,
  Scale,
  Settings,
  LogOut,
  Eye,
  EyeOff,
  Tag,
  Flame,
} from "lucide-react";
import { useApp, type ClientUser } from "./providers";
import { QuickAddModal } from "./quick-add-modal";

const MAIN_NAV = [
  { href: "/", label: "Beranda", icon: Wallet },
  { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/reports", label: "Laporan", icon: PieChart },
  { href: "/budgets", label: "Anggaran", icon: Target },
  { href: "/investments", label: "Investasi", icon: TrendingUp },
];

const MANAGE_NAV = [
  { href: "/wallets", label: "Dompet", icon: CreditCard },
  { href: "/bills", label: "Tagihan", icon: Receipt },
  { href: "/debts", label: "Utang & Piutang", icon: Scale },
  { href: "/notes", label: "Catatan", icon: BookOpen },
  { href: "/categories", label: "Kategori", icon: Tag },
  { href: "/settings", label: "Pengaturan", icon: Settings },
];

export function AppShell({
  initialUser,
  children,
}: {
  initialUser: ClientUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { setUser, openQuickAdd, privacyMode, togglePrivacy } = useApp();

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser, setUser]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-dvh bg-page text-text md:grid md:grid-cols-[76px_1fr] lg:grid-cols-[248px_1fr] 2xl:grid-cols-[264px_1fr]">
      {/* Desktop & Tablet Sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col justify-between border-r border-line bg-surface px-3 py-5 md:flex lg:px-4">
        <div className="space-y-6 overflow-y-auto">
          {/* Brand */}
          <Link
            href="/"
            className="flex items-center justify-center gap-2.5 px-2 lg:justify-start"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-hero text-white shadow-xs">
              <Flame className="size-5" />
            </span>
            <div className="hidden lg:block">
              <p className="text-lg font-semibold leading-none tracking-[-0.02em]">
                Duitku
              </p>
              <p className="mt-0.5 text-[11px] text-text-2">Keuangan Pribadi</p>
            </div>
          </Link>

          {/* Main Navigation */}
          <nav aria-label="Menu utama" className="space-y-1">
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={item.label}
                  className={`flex h-11 items-center justify-center gap-3 rounded-full px-3 text-sm font-medium transition lg:justify-start ${
                    active
                      ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                      : "text-text-2 hover:bg-surface-2 hover:text-text"
                  }`}
                >
                  <Icon className="size-5 shrink-0" strokeWidth={1.75} />
                  <span className="hidden lg:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Kelola Section */}
          <div>
            <p className="mb-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-text-2 lg:block">
              Kelola
            </p>
            <nav aria-label="Menu kelola" className="space-y-1">
              {MANAGE_NAV.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    title={item.label}
                    className={`flex h-10 items-center justify-center gap-3 rounded-full px-3 text-sm font-medium transition lg:justify-start ${
                      active
                        ? "bg-ember-100 text-ember-700 dark:bg-ember-950 dark:text-ember-300"
                        : "text-text-2 hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    <Icon className="size-4.5 shrink-0" strokeWidth={1.75} />
                    <span className="hidden lg:inline">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom Sidebar Actions */}
        <div className="space-y-2 border-t border-line pt-4">
          <button
            type="button"
            aria-label="Tambah transaksi"
            onClick={() => openQuickAdd("expense")}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
          >
            <Plus className="size-5 shrink-0" />
            <span className="hidden lg:inline">Tambah transaksi</span>
          </button>

          <div className="flex items-center justify-center gap-1 lg:justify-between lg:px-1">
            <button
              type="button"
              onClick={togglePrivacy}
              aria-label={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
              aria-pressed={privacyMode}
              title={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
              className="flex h-10 items-center gap-2 rounded-full px-2.5 text-xs font-medium text-text-2 hover:bg-surface-2 hover:text-text"
            >
              {privacyMode ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
              <span className="hidden lg:inline">
                {privacyMode ? "Privasi Aktif" : "Privasi"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar dari akun"
              title="Keluar"
              className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] pb-[calc(env(safe-area-inset-bottom)+11rem)] 3xl:max-w-[1600px] md:px-6 md:py-6 lg:px-8 2xl:px-10">
        {children}
      </main>

      {/* Mobile Floating Action Button (FAB) */}
      <button
        type="button"
        onClick={() => openQuickAdd("expense")}
        aria-label="Tambah transaksi baru"
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+8.75rem)] z-40 grid size-14 place-items-center rounded-full bg-ink text-on-ink shadow-float transition active:scale-95 md:hidden dark:bg-white dark:text-ink"
      >
        <Plus className="size-6" strokeWidth={2.25} />
      </button>

      {/* Mobile Floating Bottom Navigation. Dinaikkan 3rem dari bawah agar tidak tertutup badge "Powered by Netlify" (disisipkan Netlify, tidak bisa dihapus dari kode) di pojok kanan bawah. */}
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+3.75rem)] z-40 mx-auto flex h-16 max-w-md items-center justify-between rounded-full bg-neutral-100/90 px-2 shadow-float backdrop-blur-xl md:hidden dark:bg-neutral-900/90 dark:ring-1 dark:ring-white/10"
      >
        {MAIN_NAV.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={`grid size-12 place-items-center rounded-full transition duration-200 ${
                active
                  ? "bg-ink text-white dark:bg-white dark:text-ink"
                  : "text-neutral-500 hover:text-text"
              }`}
            >
              <Icon className="size-5.5" strokeWidth={1.75} />
            </Link>
          );
        })}
      </nav>

      <QuickAddModal />
    </div>
  );
}
