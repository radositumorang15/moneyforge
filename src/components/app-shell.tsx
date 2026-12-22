"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { invalidateCache } from "@/lib/swr-cache";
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
import { VerifyEmailBanner } from "./verify-email-banner";
import { OfflineStatus } from "./offline-status";
import { PinLockScreen } from "./pin-lock";
import { clearOfflineCaches } from "@/lib/offline-queue";
import type { I18nKey } from "@/lib/i18n";

const MAIN_NAV: { href: string; labelKey: I18nKey; icon: typeof Wallet }[] = [
  { href: "/", labelKey: "navHome", icon: Wallet },
  { href: "/transactions", labelKey: "navTransactions", icon: ArrowLeftRight },
  { href: "/reports", labelKey: "navReports", icon: PieChart },
  { href: "/budgets", labelKey: "navBudgets", icon: Target },
  { href: "/investments", labelKey: "navInvestments", icon: TrendingUp },
];

const MANAGE_NAV: { href: string; labelKey: I18nKey; icon: typeof Wallet }[] = [
  { href: "/wallets", labelKey: "navWallets", icon: CreditCard },
  { href: "/bills", labelKey: "navBills", icon: Receipt },
  { href: "/debts", labelKey: "navDebts", icon: Scale },
  { href: "/notes", labelKey: "navNotes", icon: BookOpen },
  { href: "/categories", labelKey: "navCategories", icon: Tag },
  { href: "/settings", labelKey: "navSettings", icon: Settings },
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
  const { setUser, openQuickAdd, privacyMode, togglePrivacy, t } = useApp();
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    setNavigating(false);
  }, [pathname]);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser, setUser]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    invalidateCache();
    await clearOfflineCaches();
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  function startNav(href: string) {
    const isSame = href === "/" ? pathname === "/" : pathname === href;
    if (!isSame) setNavigating(true);
  }

  return (
    <div className="min-h-dvh bg-page text-text short:grid short:grid-cols-[76px_minmax(0,1fr)] md:grid md:grid-cols-[76px_minmax(0,1fr)] lg:grid-cols-[248px_minmax(0,1fr)] 2xl:grid-cols-[264px_minmax(0,1fr)]">
      {/* Slim Top Navigation Progress Bar */}
      {navigating && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-ember-500/20"
        >
          <div className="h-full w-2/3 animate-nav-bar bg-gradient-to-r from-transparent via-ember-500 to-ember-300" />
        </div>
      )}
      {/* Desktop & Tablet Sidebar (juga tampil sebagai rel ikon di ponsel landscape short:) */}
      <aside className="sticky top-0 hidden h-dvh flex-col justify-between border-r border-line bg-surface px-3 py-5 short:flex md:flex lg:px-4">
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
              <p className="mt-0.5 text-[11px] text-text-2">{t("tagline")}</p>
            </div>
          </Link>

          {/* Main Navigation */}
          <nav aria-label={t("mainMenu")} className="space-y-1">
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
                  prefetch={true}
                  onClick={() => startNav(item.href)}
                  aria-current={active ? "page" : undefined}
                  title={t(item.labelKey)}
                  className={`flex h-11 items-center justify-center gap-3 rounded-full px-3 text-sm font-medium transition active:scale-[0.98] lg:justify-start ${
                    active
                      ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                      : "text-text-2 hover:bg-surface-2 hover:text-text"
                  }`}
                >
                  <Icon className="size-5 shrink-0" strokeWidth={1.75} />
                  <span className="hidden lg:inline">{t(item.labelKey)}</span>
                </Link>
              );
            })}
          </nav>

          {/* Kelola Section */}
          <div>
            <p className="mb-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-text-2 lg:block">
              {t("manage")}
            </p>
            <nav aria-label={t("manageMenu")} className="space-y-1">
              {MANAGE_NAV.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    title={t(item.labelKey)}
                    className={`flex h-10 items-center justify-center gap-3 rounded-full px-3 text-sm font-medium transition lg:justify-start ${
                      active
                        ? "bg-ember-100 text-ember-700 dark:bg-ember-950 dark:text-ember-300"
                        : "text-text-2 hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    <Icon className="size-4.5 shrink-0" strokeWidth={1.75} />
                    <span className="hidden lg:inline">{t(item.labelKey)}</span>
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
            aria-label={t("addTransaction")}
            onClick={() => openQuickAdd("expense")}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-on-ink transition active:scale-[0.98] dark:bg-white dark:text-ink"
          >
            <Plus className="size-5 shrink-0" />
            <span className="hidden lg:inline">{t("addTransaction")}</span>
          </button>

          <div className="flex items-center justify-center gap-1 lg:justify-between lg:px-1">
            <button
              type="button"
              onClick={togglePrivacy}
              aria-label={privacyMode ? t("showAmounts") : t("hideAmounts")}
              aria-pressed={privacyMode}
              title={privacyMode ? t("showAmounts") : t("hideAmounts")}
              className="flex h-10 items-center gap-2 rounded-full px-2.5 text-xs font-medium text-text-2 hover:bg-surface-2 hover:text-text"
            >
              {privacyMode ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
              <span className="hidden lg:inline">
                {privacyMode ? t("privacyActive") : t("privacy")}
              </span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={t("logoutAccount")}
              title={t("logout")}
              className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="mx-auto w-full min-w-0 max-w-[1440px] pb-[calc(env(safe-area-inset-bottom)+6.5rem)] 3xl:max-w-[1600px] md:px-6 md:py-6 lg:px-8 2xl:px-10">
        <div className="px-4 pt-4 md:px-0 md:pt-0">
          <VerifyEmailBanner />
          <OfflineStatus />
        </div>
        {children}
      </main>

      {/* Mobile Floating Action Button (FAB) */}
      <button
        type="button"
        onClick={() => openQuickAdd("expense")}
        aria-label={t("addTransaction")}
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-40 grid size-14 place-items-center rounded-full bg-ink text-on-ink shadow-float transition active:scale-95 short:hidden md:hidden dark:bg-white dark:text-ink"
      >
        <Plus className="size-6" strokeWidth={2.25} />
      </button>

      {/* Mobile Floating Bottom Navigation (sesuai DESIGN.md 8.8: 0.75rem di atas safe-area) */}
      <nav
        aria-label={t("mainMenu")}
        className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto flex h-16 max-w-md items-center justify-between rounded-full bg-neutral-100/90 px-2 shadow-float backdrop-blur-xl short:hidden md:hidden dark:bg-neutral-900/90 dark:ring-1 dark:ring-white/10"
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
              prefetch={true}
              onClick={() => startNav(item.href)}
              aria-label={t(item.labelKey)}
              aria-current={active ? "page" : undefined}
              className={`grid size-12 place-items-center rounded-full transition duration-200 ease-soft active:scale-90 ${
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
      <PinLockScreen />
    </div>
  );
}
