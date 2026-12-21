"use client";

import { useEffect, useState, useCallback } from "react";
import { Search, Plus, Trash2, Copy, Download, Filter } from "lucide-react";
import { useApp } from "@/components/providers";
import { Money } from "@/components/money";
import { CategoryIcon } from "@/components/category-icon";
import { formatDateID, formatTimeID } from "@/lib/format";
import { DateField } from "@/components/date-field";

type Txn = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  walletId: string;
  walletName: string;
  toWalletId: string | null;
  toWalletName: string | null;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  occurredAt: string;
  merchant: string | null;
  note: string | null;
};

export default function TransactionsPage() {
  const { openQuickAdd, refreshKey, triggerRefresh } = useApp();
  const [txns, setTxns] = useState<Txn[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount_desc" | "amount_asc">("newest");
  const [categories, setCategories] = useState<{ id: string; name: string; type: string }[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [filtersLoading, setFiltersLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (search.trim()) params.set("q", search.trim());
      if (categoryId) params.set("categoryId", categoryId);
      if (walletId) params.set("walletId", walletId);
      if (fromDate) params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
      if (toDate) params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
      const res = await fetch(`/api/transactions?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTxns(data.transactions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search, categoryId, walletId, fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Daftar kategori & dompet untuk filter; kategori awal dari ?categoryId=
  // (tautan dari grid kategori di beranda).
  useEffect(() => {
    const initialCat = new URLSearchParams(window.location.search).get("categoryId");
    if (initialCat) setCategoryId(initialCat);
    Promise.all([
      fetch("/api/categories").then((r) => (r.ok ? r.json() : { categories: [] })),
      fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })),
    ])
      .then(([c, w]) => {
        setCategories(c.categories ?? []);
        setWallets(w.wallets ?? []);
      })
      .catch(() => {})
      .finally(() => setFiltersLoading(false));
  }, []);

  async function handleDelete(id: string) {
    if (!confirm("Hapus transaksi ini?")) return;
    await fetch(`/api/transactions/${id}`, { method: "DELETE" });
    triggerRefresh();
    load();
  }

  async function handleDuplicate(t: Txn) {
    await fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: t.type,
        amount: t.amount,
        walletId: t.walletId,
        toWalletId: t.toWalletId,
        categoryId: t.categoryId,
        merchant: t.merchant,
        note: t.note,
        occurredAt: new Date().toISOString(),
      }),
    });
    triggerRefresh();
    load();
  }

  const sortedTxns = [...txns].sort((a, b) => {
    switch (sort) {
      case "oldest":
        return +new Date(a.occurredAt) - +new Date(b.occurredAt);
      case "amount_desc":
        return b.amount - a.amount;
      case "amount_asc":
        return a.amount - b.amount;
      default:
        return +new Date(b.occurredAt) - +new Date(a.occurredAt);
    }
  });

  // Kelompokkan per tanggal; urutan jumlah ditampilkan sebagai satu daftar.
  const groups: Record<string, Txn[]> =
    sort === "amount_desc" || sort === "amount_asc"
      ? { "Semua transaksi": sortedTxns }
      : sortedTxns.reduce<Record<string, Txn[]>>((acc, t) => {
          const key = formatDateID(t.occurredAt);
          (acc[key] ??= []).push(t);
          return acc;
        }, {});

  const hasActiveFilters = Boolean(fromDate || toDate || categoryId || walletId);
  function resetFilters() {
    setFromDate("");
    setToDate("");
    setCategoryId("");
    setWalletId("");
    setSort("newest");
  }

  const totalIn = txns.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const totalOut = txns.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);

  return (
    <div className="space-y-0 md:space-y-6">
      {/* Hero Header */}
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              Transaksi
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              Riwayat pemasukan, pengeluaran, dan transfer antar dompet
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/export?format=csv"
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white hover:bg-white/25"
            >
              <Download className="size-4" />
              Ekspor CSV
            </a>
            <button
              type="button"
              onClick={() => openQuickAdd("expense")}
              className="flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-ink shadow-xs transition active:scale-95"
            >
              <Plus className="size-4" />
              Catat
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Pemasukan</p>
            <Money value={totalIn} className="mt-1 block text-lg" />
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Pengeluaran</p>
            <Money value={totalOut} className="mt-1 block text-lg" />
          </div>
        </div>
      </section>

      {/* Sheet Content */}
      <section className="relative -mt-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-card md:p-6 md:shadow-card md:pb-6 dark:md:border dark:md:border-line">
        {/* Search & Filter */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-2" />
            <input
              type="search"
              placeholder="Cari judul/toko, catatan, kategori..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-full border border-line bg-surface-2 pl-10 pr-4 text-sm focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <Filter className="mr-1 size-4 shrink-0 text-text-2" />
            {(
              [
                { id: "all", label: "Semua" },
                { id: "expense", label: "Pengeluaran" },
                { id: "income", label: "Pemasukan" },
                { id: "transfer", label: "Transfer" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-medium transition ${
                  typeFilter === f.id
                    ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                    : "bg-surface-2 text-text-2 hover:text-text"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filter rentang tanggal, kategori, dompet, pengurutan */}
        <div className="mb-5 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          <label className="block">
            <span className="mb-1 block text-label text-text-2">
              Dari tanggal{fromDate ? ` — ${formatDateID(fromDate)}` : ""}
            </span>
            <DateField
              value={fromDate}
              max={toDate || undefined}
              onChange={setFromDate}
              ariaLabel="Dari tanggal"
              allowClear
              className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">
              Sampai tanggal{toDate ? ` — ${formatDateID(toDate)}` : ""}
            </span>
            <DateField
              value={toDate}
              min={fromDate || undefined}
              onChange={setToDate}
              ariaLabel="Sampai tanggal"
              allowClear
              className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Kategori</span>
            <select
              value={categoryId}
              disabled={filtersLoading}
              onChange={(e) => setCategoryId(e.target.value)}
              className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none disabled:animate-pulse disabled:opacity-60"
            >
              <option value="">{filtersLoading ? "Memuat kategori…" : "Semua kategori"}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type === "income" ? "Pemasukan" : "Pengeluaran"})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Dompet</span>
            <select
              value={walletId}
              disabled={filtersLoading}
              onChange={(e) => setWalletId(e.target.value)}
              className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none disabled:animate-pulse disabled:opacity-60"
            >
              <option value="">{filtersLoading ? "Memuat dompet…" : "Semua dompet"}</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 block lg:col-span-1">
            <span className="mb-1 block text-label text-text-2">Urutkan</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none"
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
              <option value="amount_desc">Jumlah terbesar</option>
              <option value="amount_asc">Jumlah terkecil</option>
            </select>
          </label>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="mb-5 h-9 rounded-full bg-surface-2 px-4 text-xs font-semibold text-text-2 hover:text-text"
          >
            Atur ulang filter
          </button>
        )}

        {/* List grouped by day */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-tile bg-surface-2" />
            ))}
          </div>
        ) : txns.length === 0 ? (
          <div className="rounded-tile bg-surface-2 p-10 text-center">
            <p className="text-base font-semibold">Tidak ada transaksi ditemukan</p>
            <p className="mt-1 text-sm text-text-2">
              Tambahkan transaksi baru atau ubah filter pencarian.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(groups).map(([dateLabel, items]) => (
              <div key={dateLabel}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-2">
                  {dateLabel}
                </h3>
                <ul className="divide-y divide-line rounded-tile border border-line bg-surface px-3">
                  {items.map((t) => {
                    const isExpense = t.type === "expense";
                    const isIncome = t.type === "income";
                    return (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2"
                            style={{ color: t.categoryColor }}
                          >
                            <CategoryIcon name={t.categoryIcon} className="size-4.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {t.merchant || t.categoryName}
                            </p>
                            <p className="truncate text-caption text-text-2">
                              {formatTimeID(t.occurredAt)} · {t.walletName}
                              {t.toWalletName ? ` → ${t.toWalletName}` : ""}
                              {t.note ? ` · ${t.note}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Money
                            value={isExpense ? -t.amount : t.amount}
                            showPlus={isIncome}
                            className={`text-sm font-semibold ${
                              isIncome
                                ? "text-positive"
                                : t.type === "transfer"
                                ? "text-info"
                                : "text-text"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => handleDuplicate(t)}
                            title="Duplikasi"
                            aria-label="Duplikasi transaksi"
                            className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text"
                          >
                            <Copy className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            title="Hapus"
                            aria-label="Hapus transaksi"
                            className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
