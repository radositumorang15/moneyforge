"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowDownLeft,
  Bell,
  Calendar,
  Eye,
  EyeOff,
  CreditCard,
  TrendingUp,
  Target,
  Receipt,
  BookOpen,
  Scale,
  Settings,
  Wallet,
} from "lucide-react";
import { useApp } from "./providers";
import { Money } from "./money";
import { CategoryIcon } from "./category-icon";
import { HeroChart, type HeroChartPoint } from "./hero-chart";
import { formatPercentID, formatRelativeDayID } from "@/lib/format";

type DashboardData = {
  totalWalletBalance: number;
  netWorth: number;
  totalInvestmentValue: number;
  investmentUnrealizedPL: number;
  investmentUnrealizedPLPct: number;
  totalDebtRemaining: number;
  currentMonth: {
    label: string;
    income: number;
    expense: number;
    net: number;
    incomeDeltaPct: number;
    expenseDeltaPct: number;
  };
  chartSeries: HeroChartPoint[];
  expenseCategories: {
    id: string;
    name: string;
    icon: string;
    color: string;
    total: number;
    prevTotal: number;
    deltaPct: number;
  }[];
  incomeCategories: {
    id: string;
    name: string;
    icon: string;
    color: string;
    total: number;
    prevTotal: number;
    deltaPct: number;
  }[];
  recentTransactions: {
    id: string;
    type: string;
    amount: number;
    occurredAt: string;
    merchant: string | null;
    note: string | null;
    walletName: string;
    toWalletName: string | null;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
  }[];
  budgets: {
    id: string;
    categoryName: string;
    categoryIcon: string;
    categoryColor: string;
    limit: number;
    spent: number;
    remaining: number;
    pct: number;
  }[];
  wallets: {
    id: string;
    name: string;
    type: string;
    balance: number;
    cardLast4: string | null;
  }[];
  unreadNotifications: number;
  notifications: {
    id: string;
    kind: string;
    title: string;
    body: string;
    link: string | null;
    readAt: string | null;
    createdAt: string;
  }[];
};

export function DashboardClient({
  initialData,
  userName,
  currency,
}: {
  initialData: DashboardData;
  userName: string;
  currency: string;
}) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [heroTab, setHeroTab] = useState<"expense" | "income">("expense");
  const [notifOpen, setNotifOpen] = useState(false);
  const [animatedAmount, setAnimatedAmount] = useState<number>(initialData.currentMonth.expense);
  const { openQuickAdd, privacyMode, togglePrivacy, refreshKey } = useApp();

  // Hitung naik 600ms sekali saat pertama dimuat (menghormati prefers-reduced-motion)
  useEffect(() => {
    const target =
      heroTab === "expense" ? data.currentMonth.expense : data.currentMonth.income;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || target <= 0) {
      setAnimatedAmount(target);
      return;
    }
    const startVal = 0;
    const duration = 600;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimatedAmount(startVal + (target - startVal) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [heroTab, data.currentMonth.expense, data.currentMonth.income]);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (refreshKey > 0) reload();
  }, [refreshKey, reload]);

  async function markAllNotifsRead() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    }).catch(() => {});
    reload();
  }

  async function markNotifRead(id: string) {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", id }),
    }).catch(() => {});
    reload();
  }

  const activeAmount =
    heroTab === "expense" ? data.currentMonth.expense : data.currentMonth.income;
  const activeDelta =
    heroTab === "expense"
      ? data.currentMonth.expenseDeltaPct
      : data.currentMonth.incomeDeltaPct;
  const activeCategories =
    heroTab === "expense" ? data.expenseCategories : data.incomeCategories;
  const primaryWallet = data.wallets[0];
  const initials = userName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="grid grid-cols-1 gap-0 md:gap-5 lg:grid-cols-12 lg:gap-6">
      {/* HERO SECTION (Top on mobile, 8 cols on desktop) */}
      <section className="relative isolate overflow-hidden rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-12 text-white md:rounded-sheet md:p-7 lg:col-span-8 lg:p-8">
        {/* Top bar: Avatar + Greeting + Bell */}
        <div className="mb-5 flex items-center justify-between">
          <Link href="/settings" className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-white/20 text-sm font-semibold ring-1 ring-white/30">
              {initials}
            </span>
            <div className="leading-tight">
              <p className="text-xs text-white/75">Selamat datang,</p>
              <p className="text-sm font-semibold">{userName}</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePrivacy}
              aria-label={privacyMode ? "Tampilkan nominal" : "Sembunyikan nominal"}
              className="glass grid size-10 place-items-center rounded-full text-white transition hover:bg-white/25"
            >
              {privacyMode ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifikasi"
                className="glass relative grid size-10 place-items-center rounded-full text-white transition hover:bg-white/25"
              >
                <Bell className="size-4.5" />
                {data.unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-white px-1 text-[10px] font-bold text-ember-700 ring-2 ring-ember-700">
                    {data.unreadNotifications > 99 ? "99+" : data.unreadNotifications}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 z-30 mt-2 w-80 max-w-[85vw] rounded-card bg-surface p-4 text-text shadow-float ring-1 ring-line">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      Notifikasi
                      {data.unreadNotifications > 0
                        ? ` (${data.unreadNotifications} belum dibaca)`
                        : ""}
                    </p>
                    {data.unreadNotifications > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotifsRead}
                        className="text-caption font-semibold text-accent"
                      >
                        Tandai semua terbaca
                      </button>
                    )}
                  </div>
                  {data.notifications.length === 0 ? (
                    <p className="mt-2 text-caption text-text-2">
                      Belum ada peringatan anggaran atau tagihan.
                    </p>
                  ) : (
                    <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                      {data.notifications.map((n) => {
                        const inner = (
                          <>
                            <p className="font-semibold">
                              {!n.readAt && (
                                <span className="mr-1.5 inline-block size-2 rounded-full bg-accent align-middle" />
                              )}
                              {n.title}
                            </p>
                            <p className="mt-0.5 text-text-2">{n.body}</p>
                            <p className="mt-1 text-[11px] text-text-2">
                              {formatRelativeDayID(n.createdAt)}
                            </p>
                          </>
                        );
                        const cls = `block w-full rounded-tile p-2.5 text-left text-xs ${
                          n.readAt ? "bg-surface-2 opacity-75" : "bg-surface-2 ring-1 ring-accent/40"
                        }`;
                        return (
                          <li key={n.id}>
                            {n.link ? (
                              <Link
                                href={n.link}
                                className={cls}
                                onClick={() => {
                                  if (!n.readAt) markNotifRead(n.id);
                                }}
                              >
                                {inner}
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className={cls}
                                onClick={() => {
                                  if (!n.readAt) markNotifRead(n.id);
                                }}
                              >
                                {inner}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Segmented Tabs: Pemasukan / Pengeluaran (matching screenshot) */}
        <div role="tablist" className="glass mx-auto flex max-w-md rounded-full p-1">
          <button
            role="tab"
            type="button"
            aria-selected={heroTab === "income"}
            onClick={() => setHeroTab("income")}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-medium text-white/80 transition duration-250 ease-soft aria-selected:bg-white/25 aria-selected:text-white"
          >
            <ArrowDownLeft className="size-4" />
            Pemasukan
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={heroTab === "expense"}
            onClick={() => setHeroTab("expense")}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-medium text-white/80 transition duration-250 ease-soft aria-selected:bg-white/25 aria-selected:text-white"
          >
            <ArrowUpRight className="size-4" />
            Pengeluaran
          </button>
        </div>

        {/* Main Hero Balance + Delta Chip + Calendar Button */}
        <div className="mt-6 flex items-start justify-between gap-3">
          <div>
            <span className="glass inline-flex h-7 items-center gap-1 rounded-full px-3 text-caption font-medium text-white">
              {activeDelta >= 0 ? (
                <ArrowUpRight className="size-3.5" />
              ) : (
                <ArrowDownRight className="size-3.5" />
              )}
              {formatPercentID(activeDelta)} bulan ini
            </span>
            <div className="mt-2">
              <Money
                value={animatedAmount}
                currency={currency}
                className="text-balance sm:text-5xl lg:text-[54px]"
                prefixClassName="opacity-55"
                decimalClassName="text-ember-300"
              />
            </div>
            <p className="mt-1.5 text-caption text-white/80">
              Total Saldo Dompet:{" "}
              <Money
                value={data.totalWalletBalance}
                currency={currency}
                className="font-semibold text-white"
                prefixClassName="opacity-70"
              />{" "}
              · Kekayaan Bersih:{" "}
              <Money
                value={data.netWorth}
                currency={currency}
                className="font-semibold text-white"
                prefixClassName="opacity-70"
              />
            </p>
          </div>

          <Link
            href="/reports"
            title="Lihat Laporan Bulanan"
            className="glass grid size-11 shrink-0 place-items-center rounded-full text-white transition hover:bg-white/25"
          >
            <Calendar className="size-5" />
          </Link>
        </div>

        {/* Hero Interactive Area Chart with Black Floating Tooltip */}
        <HeroChart data={data.chartSeries} mode={heroTab} currency={currency} />

        {/* Quick Action Glass Buttons (matching screenshot Deposit / Withdraw) */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => openQuickAdd("income")}
            className="glass flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-white transition hover:bg-white/25 active:scale-[0.98]"
          >
            <ArrowDownLeft className="size-4" />
            Pemasukan
          </button>
          <button
            type="button"
            onClick={() => openQuickAdd("expense")}
            className="glass flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-white transition hover:bg-white/25 active:scale-[0.98]"
          >
            <ArrowUpRight className="size-4" />
            Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => openQuickAdd("transfer")}
            className="glass col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-white transition hover:bg-white/25 active:scale-[0.98] sm:col-span-1"
          >
            <CreditCard className="size-4" />
            Transfer
          </button>
        </div>
        {/* Pemasukan vs pengeluaran periode ini (keduanya tampil) */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="glass min-w-0 rounded-tile p-3">
            <p className="truncate text-caption text-white/75">Pemasukan</p>
            <Money value={data.currentMonth.income} currency={currency} className="mt-0.5 block truncate text-sm font-semibold sm:text-base" />
          </div>
          <div className="glass min-w-0 rounded-tile p-3">
            <p className="truncate text-caption text-white/75">Pengeluaran</p>
            <Money value={data.currentMonth.expense} currency={currency} className="mt-0.5 block truncate text-sm font-semibold sm:text-base" />
          </div>
          <div className="glass col-span-2 min-w-0 rounded-tile p-3 sm:col-span-1">
            <p className="truncate text-caption text-white/75">Selisih</p>
            <Money value={data.currentMonth.net} currency={currency} showPlus className="mt-0.5 block truncate text-sm font-semibold sm:text-base" />
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN ON DESKTOP: Matte Black Wallet Card + Recent Transactions */}
      <div className="relative -mt-6 space-y-5 rounded-t-sheet bg-surface px-4 pt-6 pb-8 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:col-span-4 lg:row-span-2">
        {/* Matte Black Primary Wallet Card (matching screenshot) */}
        <Link
          href="/wallets"
          className="group relative block overflow-hidden rounded-card bg-gradient-to-br from-[#1C1C1F] via-[#0A0A0A] to-[#151517] p-5 text-white shadow-card transition hover:scale-[1.01]"
        >
          <div className="pointer-events-none absolute -right-8 -bottom-8 size-36 rounded-full bg-ember-500/25 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="text-caption font-medium text-white/65">
              {primaryWallet?.name ?? "Dompet Utama"}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/80">
              {data.wallets.length} dompet
            </span>
          </div>
          <div className="mt-4">
            <Money
              value={data.totalWalletBalance}
              currency={currency}
              className="text-2xl font-semibold"
              prefixClassName="text-white/55"
            />
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-white/60">
            <span className="tabular tracking-widest">
              •••• {primaryWallet?.cardLast4 ?? "4367"}
            </span>
            <span className="text-ember-300 group-hover:underline">
              Kelola dompet →
            </span>
          </div>
        </Link>

        {/* Recent Transactions Sheet/Card */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line dark:md:shadow-none">
          <header className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">
              Transaksi Terakhir
            </h2>
            <Link
              href="/transactions"
              className="text-sm font-medium text-text-2 hover:text-text"
            >
              Lihat semua
            </Link>
          </header>

          {data.recentTransactions.length === 0 ? (
            <div className="rounded-tile bg-surface-2 p-6 text-center">
              <p className="text-sm font-medium">Belum ada transaksi</p>
              <p className="mt-1 text-caption text-text-2">
                Catat pengeluaran pertamamu dalam kurang dari 10 detik.
              </p>
              <button
                type="button"
                onClick={() => openQuickAdd("expense")}
                className="mt-4 h-10 rounded-full bg-ink px-5 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
              >
                + Tambah Transaksi
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {data.recentTransactions.slice(0, 5).map((t) => {
                const isExpense = t.type === "expense";
                const isIncome = t.type === "income";
                return (
                  <li
                    key={t.id}
                    className="grid min-h-14 grid-cols-[auto_1fr_auto] items-center gap-3 py-3"
                  >
                    <span
                      className="grid size-10 place-items-center rounded-full bg-surface-2"
                      style={{ color: t.categoryColor }}
                    >
                      <CategoryIcon name={t.categoryIcon} className="size-4.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {t.merchant || t.categoryName}
                      </p>
                      <p className="truncate text-caption text-text-2">
                        {formatRelativeDayID(t.occurredAt)} · {t.walletName}
                      </p>
                    </div>
                    <div className="text-right">
                      <Money
                        value={isExpense ? -t.amount : t.amount}
                        currency={currency}
                        showPlus={isIncome}
                        className={`text-sm font-semibold ${
                          isIncome ? "text-positive" : "text-text"
                        }`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Investment Mini Summary */}
        <Link
          href="/investments"
          className="block rounded-card bg-surface p-5 shadow-card transition hover:ring-1 hover:ring-accent/40 dark:border dark:border-line"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp className="size-4 text-accent" />
              Portofolio Investasi
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${
                data.investmentUnrealizedPL >= 0
                  ? "bg-positive/10 text-positive"
                  : "bg-negative/10 text-negative"
              }`}
            >
              {data.investmentUnrealizedPL >= 0 ? "↗" : "↘"}{" "}
              {formatPercentID(data.investmentUnrealizedPLPct)}
            </span>
          </div>
          <div className="mt-3">
            <Money
              value={data.totalInvestmentValue}
              currency={currency}
              className="text-2xl"
            />
          </div>
          <p className="mt-1 text-caption text-text-2">
            Untung/rugi belum terealisasi:{" "}
            <Money
              value={data.investmentUnrealizedPL}
              currency={currency}
              showPlus
              className={
                data.investmentUnrealizedPL >= 0 ? "text-positive" : "text-negative"
              }
            />
          </p>
        </Link>
      </div>

      {/* CATEGORIES TILES + BUDGETS (Bottom-left on desktop, middle on mobile) */}
      <div className="space-y-5 bg-surface px-4 pb-32 md:bg-transparent md:px-0 md:pb-6 lg:col-span-8">
        {/* Categories Grid (exact match to DESIGN.md 8.7 & screenshot) */}
        <section className="@container md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line dark:md:shadow-none">
          <header className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-[-0.01em]">Kategori</h2>
            <Link
              href="/categories"
              className="text-sm font-medium text-text-2 hover:text-text"
            >
              Lihat semua
            </Link>
          </header>

          {activeCategories.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
              Belum ada kategori {heroTab === "expense" ? "pengeluaran" : "pemasukan"}.
            </p>
          ) : (
          <div className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {activeCategories.map((cat) => {
              const up = cat.deltaPct >= 0;
              // DESIGN.md 2.3: For expenses, up = negative (red), down = positive (green). Opposite for income.
              const isGood = heroTab === "expense" ? !up : up;
              return (
                <Link
                  key={cat.id}
                  href={`/transactions?categoryId=${cat.id}`}
                  className="flex h-full min-h-28 flex-col justify-between rounded-tile bg-surface-2 p-4 transition active:scale-[0.98] hover:bg-ember-50 dark:hover:bg-white/10"
                >
                  <div className="flex items-start justify-between gap-2 text-label text-text-2">
                    <span className="line-clamp-2 min-w-0 flex-1 break-words font-medium leading-snug" title={cat.name}>{cat.name}</span>
                    <CategoryIcon
                      name={cat.icon}
                      className="size-4.5 shrink-0 text-text-2"
                    />
                  </div>
                  <div className="mt-3">
                    <Money
                      value={cat.total}
                      currency={currency}
                      className="text-lg font-semibold"
                    />
                    <p
                      className={`mt-1 text-caption font-medium ${
                        cat.total === 0 && cat.prevTotal === 0
                          ? "text-text-2"
                          : isGood
                          ? "text-positive"
                          : "text-negative"
                      }`}
                    >
                      {cat.total === 0 && cat.prevTotal === 0
                        ? "Belum ada transaksi"
                        : `${up ? "↗" : "↘"} ${formatPercentID(cat.deltaPct)} dari bulan lalu`}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
          )}
        </section>

        {/* Sisa Anggaran: selalu tampil; empty state + CTA bila belum ada */}
        {data.budgets.length === 0 ? (
          <section className="rounded-card bg-surface p-5 shadow-card dark:border dark:border-line dark:shadow-none">
            <header className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Target className="size-4.5 text-accent" />
                Sisa Anggaran Bulan Ini
              </h2>
              <Link href="/budgets" className="text-sm font-medium text-text-2">
                Kelola
              </Link>
            </header>
            <p className="text-sm text-text-2">
              Belum ada anggaran bulan ini, jadi sisa anggaran belum bisa
              dihitung. Buat anggaran untuk melihat sisa dan peringatan
              80%/100% di sini.
            </p>
            <Link
              href="/budgets"
              className="mt-3 inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              Buat Anggaran
            </Link>
          </section>
        ) : (
          <section className="rounded-card bg-surface p-5 shadow-card dark:border dark:border-line">
            <header className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Target className="size-4.5 text-accent" />
                Sisa Anggaran Bulan Ini
              </h2>
              <Link href="/budgets" className="text-sm font-medium text-text-2">
                Kelola
              </Link>
            </header>
            <div className="space-y-3">
              {data.budgets.slice(0, 4).map((b) => {
                const barColor =
                  b.pct >= 100
                    ? "bg-negative"
                    : b.pct >= 80
                    ? "bg-warning"
                    : "bg-accent";
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{b.categoryName}</span>
                      <span className="tabular text-text-2">
                        <Money value={b.spent} currency={currency} className="text-text" /> /{" "}
                        <Money value={b.limit} currency={currency} className="font-normal text-text-2" />
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(100, b.pct)}%` }}
                      />
                    </div>
                    <p className={`text-caption tabular ${b.remaining < 0 ? "font-medium text-negative" : "text-text-2"}`}>
                      {b.remaining >= 0 ? (
                        <>Sisa <Money value={b.remaining} currency={currency} className="font-medium" /> ({Math.round(b.pct)}% terpakai)</>
                      ) : (
                        <>Melewati batas <Money value={Math.abs(b.remaining)} currency={currency} className="font-medium" /> ({Math.round(b.pct)}% terpakai)</>
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Mobile Quick Links to Kelola modules */}
        <section className="grid grid-cols-5 gap-2 md:hidden">
          {[
            { href: "/wallets", label: "Dompet", icon: Wallet },
            { href: "/bills", label: "Tagihan", icon: Receipt },
            { href: "/debts", label: "Utang", icon: Scale },
            { href: "/notes", label: "Catatan", icon: BookOpen },
            { href: "/settings", label: "Atur", icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center gap-1.5 rounded-tile bg-surface-2 py-3 text-center"
              >
                <Icon className="size-4.5 text-text" strokeWidth={1.75} />
                <span className="text-[11px] font-medium text-text-2">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </section>
      </div>
    </div>
  );
}
