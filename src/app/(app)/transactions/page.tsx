"use client";

import { useEffect, useState, useCallback } from "react";
import { Search, Plus, Trash2, Copy, Download, Filter, Pencil, X, Paperclip, Split, Undo2 } from "lucide-react";
import { TagInput } from "@/components/tag-input";
import { useApp } from "@/components/providers";
import { Money } from "@/components/money";
import { getCached, setCached } from "@/lib/swr-cache";
import { CategoryIcon } from "@/components/category-icon";
import { formatDateID, formatTimeID } from "@/lib/format";
import { DateField } from "@/components/date-field";
import { RecurringPanel } from "@/components/recurring-panel";
import { SplitEditor, type SplitDraft } from "@/components/split-editor";
import { AttachmentsPanel } from "@/components/attachments-panel";
import { DateTimeField } from "@/components/date-field";
import { formatDateTimeID } from "@/lib/format";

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
  tags: string[];
  isAdjustment?: boolean;
  isSystem?: boolean;
  currency?: string | null;
  originalAmount?: number | null;
  fxRate?: number;
  splits?: { id: string; categoryId: string; amount: number; note: string | null }[];
  attachmentCount?: number;
};

const PAGE_SIZE = 50;

export default function TransactionsPage() {
  const { openQuickAdd, refreshKey, triggerRefresh, user, t } = useApp();
  const [txns, setTxns] = useState<Txn[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount_desc" | "amount_asc">("newest");
  const [categories, setCategories] = useState<{ id: string; name: string; type: string; parentId?: string | null }[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [filtersLoading, setFiltersLoading] = useState(true);
  const [tagFilter, setTagFilter] = useState("");
  const [total, setTotal] = useState(0);
  const [totalIn, setTotalIn] = useState(0);
  const [totalOut, setTotalOut] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [editTxn, setEditTxn] = useState<Txn | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editMerchant, setEditMerchant] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editWalletId, setEditWalletId] = useState("");
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editType, setEditType] = useState<"income" | "expense" | "transfer">("expense");
  const [editToWalletId, setEditToWalletId] = useState("");
  const [editOccurredAt, setEditOccurredAt] = useState("");
  const [editSplitMode, setEditSplitMode] = useState(false);
  const [editSplits, setEditSplits] = useState<SplitDraft[]>([]);
  const [undoTxn, setUndoTxn] = useState<{ id: string; label: string } | null>(null);
  const [undoError, setUndoError] = useState("");

  const buildParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (search.trim()) params.set("q", search.trim());
      if (tagFilter.trim()) params.set("tag", tagFilter.trim());
      if (categoryId) params.set("categoryId", categoryId);
      if (walletId) params.set("walletId", walletId);
      if (fromDate) params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
      if (toDate) params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
      params.set("sort", sort);
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      return params;
    },
    [typeFilter, search, tagFilter, categoryId, walletId, fromDate, toDate, sort]
  );

  const load = useCallback(async () => {
    const qs = buildParams(0).toString();
    const cacheKey = `txns:${qs}`;
    const cached = getCached<{
      transactions: Txn[];
      total: number;
      totalIncome: number;
      totalExpense: number;
      hasMore: boolean;
    }>(cacheKey);
    if (cached) {
      setTxns(cached.transactions);
      setTotal(cached.total);
      setTotalIn(cached.totalIncome);
      setTotalOut(cached.totalExpense);
      setHasMore(cached.hasMore);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setLoadError("");
    try {
      const res = await fetch(`/api/transactions?${qs}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!cached) {
          setLoadError(data.error || "Gagal memuat transaksi.");
          setTxns([]);
          setTotal(0);
          setHasMore(false);
        }
        return;
      }
      const next = {
        transactions: data.transactions ?? [],
        total: data.total ?? 0,
        totalIncome: data.totalIncome ?? 0,
        totalExpense: data.totalExpense ?? 0,
        hasMore: Boolean(data.hasMore),
      };
      setTxns(next.transactions);
      setTotal(next.total);
      setTotalIn(next.totalIncome);
      setTotalOut(next.totalExpense);
      setHasMore(next.hasMore);
      setCached(cacheKey, next);
    } catch {
      if (!cached) {
        setLoadError("Terjadi kesalahan jaringan saat memuat transaksi.");
      }
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  async function loadMore() {
    setLoadingMore(true);
    setLoadError("");
    try {
      const res = await fetch(
        `/api/transactions?${buildParams(txns.length).toString()}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error || "Gagal memuat transaksi berikutnya.");
        return;
      }
      setTxns((prev) => [...prev, ...(data.transactions ?? [])]);
      setTotal(data.total ?? total);
      setTotalIn(data.totalIncome ?? totalIn);
      setTotalOut(data.totalExpense ?? totalOut);
      setHasMore(Boolean(data.hasMore));
    } catch {
      setLoadError("Terjadi kesalahan jaringan saat memuat transaksi.");
    } finally {
      setLoadingMore(false);
    }
  }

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

  async function handleDelete(t: Txn) {
    if (!confirm("Hapus transaksi ini? Kamu bisa mengurungkannya setelah terhapus.")) return;
    setActionError("");
    setUndoError("");
    const res = await fetch(`/api/transactions/${t.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setActionError(data.error || "Gagal menghapus transaksi.");
      return;
    }
    setUndoTxn({ id: t.id, label: t.merchant || t.categoryName });
    triggerRefresh();
    load();
  }

  async function handleUndoDelete() {
    if (!undoTxn) return;
    setUndoError("");
    const res = await fetch(`/api/transactions/${undoTxn.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore: true }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setUndoError(data.error || "Gagal mengurungkan penghapusan.");
      return;
    }
    setUndoTxn(null);
    triggerRefresh();
    load();
  }

  async function handleDuplicate(t: Txn) {
    setActionError("");
    const res = await fetch("/api/transactions", {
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
        tags: t.tags ?? [],
        splits:
          t.splits && t.splits.length > 0
            ? t.splits.map((sp) => ({ categoryId: sp.categoryId, amount: sp.amount }))
            : undefined,
        occurredAt: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setActionError(data.error || "Gagal menduplikasi transaksi.");
      return;
    }
    triggerRefresh();
    load();
  }

  function openEdit(t: Txn) {
    setEditTxn(t);
    setEditType(t.type);
    setEditAmount(String(Math.round(t.amount)));
    setEditMerchant(t.merchant ?? "");
    setEditNote(t.note ?? "");
    setEditTags(t.tags ?? []);
    setEditCategoryId(t.categoryId ?? "");
    setEditWalletId(t.walletId);
    setEditToWalletId(t.toWalletId ?? wallets.find((w) => w.id !== t.walletId)?.id ?? "");
    const d = new Date(t.occurredAt);
    setEditOccurredAt(
      new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    );
    const hasSplits = Boolean(t.splits && t.splits.length > 0);
    setEditSplitMode(hasSplits);
    setEditSplits(
      hasSplits
        ? t.splits!.map((sp) => ({ categoryId: sp.categoryId, amount: String(Math.round(sp.amount)) }))
        : []
    );
    setEditError("");
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTxn) return;
    const num = Number(editAmount);
    if (!num || num <= 0) {
      setEditError("Nominal harus lebih dari 0.");
      return;
    }
    let splitPayload: { categoryId: string; amount: number }[] | undefined;
    if (editType !== "transfer" && editSplitMode) {
      const cleaned = editSplits
        .map((sp) => ({ categoryId: sp.categoryId, amount: Number(sp.amount) || 0 }))
        .filter((sp) => sp.categoryId && sp.amount > 0);
      if (cleaned.length < 2) {
        setEditError("Split membutuhkan minimal 2 kategori dengan nominal.");
        return;
      }
      if (Math.abs(cleaned.reduce((sum, sp) => sum + sp.amount, 0) - num) > 0.01) {
        setEditError("Jumlah split harus sama dengan nominal transaksi.");
        return;
      }
      splitPayload = cleaned;
    } else if (editTxn.splits && editTxn.splits.length > 0) {
      // Split dimatikan / jadi transfer: hapus split lama.
      splitPayload = [];
    }
    if (editType === "transfer" && (!editToWalletId || editToWalletId === editWalletId)) {
      setEditError("Transfer membutuhkan dompet tujuan yang berbeda.");
      return;
    }
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await fetch(`/api/transactions/${editTxn.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: editType,
          amount: num,
          merchant: editType === "transfer" ? null : editMerchant.trim() || null,
          note: editNote.trim() || null,
          tags: editTags,
          categoryId:
            editType === "transfer"
              ? null
              : splitPayload && splitPayload.length > 0
                ? splitPayload[0].categoryId
                : editCategoryId || null,
          walletId: editWalletId,
          toWalletId: editType === "transfer" ? editToWalletId : null,
          occurredAt: editOccurredAt ? new Date(editOccurredAt).toISOString() : undefined,
          splits: splitPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || "Gagal menyimpan perubahan transaksi.");
        return;
      }
      setEditTxn(null);
      triggerRefresh();
      load();
    } catch {
      setEditError("Terjadi kesalahan jaringan.");
    } finally {
      setSavingEdit(false);
    }
  }

  // Pengurutan dilakukan server agar paginasi konsisten.
  const sortedTxns = txns;

  // Kelompokkan per tanggal; urutan jumlah ditampilkan sebagai satu daftar.
  const groups: Record<string, Txn[]> =
    sort === "amount_desc" || sort === "amount_asc"
      ? { "Semua transaksi": sortedTxns }
      : sortedTxns.reduce<Record<string, Txn[]>>((acc, t) => {
          const key = formatDateID(t.occurredAt);
          (acc[key] ??= []).push(t);
          return acc;
        }, {});

  const hasActiveFilters = Boolean(
    fromDate || toDate || categoryId || walletId || tagFilter.trim()
  );
  function resetFilters() {
    setFromDate("");
    setToDate("");
    setCategoryId("");
    setWalletId("");
    setTagFilter("");
    setSort("newest");
  }

  return (
    <>
    <div className="space-y-0 md:space-y-6">
      {/* Hero Header */}
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              {t("transactionsTitle")}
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
            <a
              href="/settings"
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white hover:bg-white/25"
              title="Impor CSV ada di Pengaturan"
            >
              <Download className="size-4 rotate-180" />
              Impor CSV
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

        <div className="mb-3 sm:max-w-sm">
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Filter tag</span>
            <input
              type="search"
              placeholder="mis. liburan"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm focus:border-accent focus:bg-surface focus:outline-none"
            />
          </label>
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

        {(loadError || actionError) && (
          <p className="mb-5 rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
            {loadError || actionError}
          </p>
        )}
        {!loading && total > 0 && (
          <p className="mb-3 text-caption text-text-2" aria-live="polite">
            Menampilkan {txns.length} dari {total} transaksi
            {search.trim() || hasActiveFilters ? " yang cocok dengan filter" : ""}.
            Total pemasukan/pengeluaran di atas dihitung dari seluruh hasil filter
            (penyesuaian saldo tidak dihitung).
          </p>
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
                              {t.currency && t.originalAmount != null
                                ? ` · ${t.currency} ${t.originalAmount.toLocaleString("id-ID")} @ ${Number(t.fxRate || 1).toLocaleString("id-ID")}`
                                : ""}
                              {t.isAdjustment ? " · Penyesuaian rekonsiliasi" : ""}
                              {t.isSystem && !t.isAdjustment ? " · Transaksi sistem modul" : ""}
                            </p>
                            {((t.splits?.length ?? 0) > 0 || (t.attachmentCount ?? 0) > 0) && (
                              <span className="mt-1 flex flex-wrap gap-1">
                                {(t.splits?.length ?? 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-text-2">
                                    <Split className="size-3" /> Split {t.splits!.length} kategori
                                  </span>
                                )}
                                {(t.attachmentCount ?? 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-text-2">
                                    <Paperclip className="size-3" /> {t.attachmentCount} struk
                                  </span>
                                )}
                              </span>
                            )}
                            {t.tags?.length > 0 && (
                              <span className="mt-1 flex flex-wrap gap-1">
                                {t.tags.map((tag) => (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() => setTagFilter(tag)}
                                    title={`Filter tag ${tag}`}
                                    className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/20"
                                  >
                                    #{tag}
                                  </button>
                                ))}
                              </span>
                            )}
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
                          {!t.isAdjustment && !t.isSystem && (
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            title="Edit transaksi"
                            aria-label="Edit transaksi"
                            className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          )}
                          {!t.isAdjustment && !t.isSystem && (
                          <button
                            type="button"
                            onClick={() => handleDuplicate(t)}
                            title="Duplikasi"
                            aria-label="Duplikasi transaksi"
                            className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text"
                          >
                            <Copy className="size-3.5" />
                          </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(t)}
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
            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="h-11 rounded-full bg-surface-2 px-6 text-sm font-semibold text-text disabled:opacity-60"
                >
                  {loadingMore
                    ? "Memuat..."
                    : `Muat lagi (${total - txns.length} transaksi tersisa)`}
                </button>
              </div>
            )}
          </div>
        )}
        <RecurringPanel currency={user?.currency ?? "IDR"} />
      </section>
    </div>

      {undoTxn && (
        <div className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full bg-ink px-5 py-3 text-sm text-on-ink shadow-float dark:bg-white dark:text-ink" role="status">
          <span className="truncate">Transaksi “{undoTxn.label}” dihapus.</span>
          <span className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={handleUndoDelete} className="flex items-center gap-1 font-semibold text-ember-300 dark:text-accent">
              <Undo2 className="size-4" /> Urungkan
            </button>
            <button type="button" aria-label="Tutup pemberitahuan" onClick={() => setUndoTxn(null)} className="opacity-70 hover:opacity-100">
              <X className="size-4" />
            </button>
          </span>
          {undoError && <span className="text-negative">{undoError}</span>}
        </div>
      )}

      {editTxn && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => setEditTxn(null)}>
          <form onSubmit={submitEdit} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Edit transaksi" className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Edit Transaksi</h3>
              <button type="button" aria-label="Tutup" onClick={() => setEditTxn(null)} className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text">
                <X className="size-4" />
              </button>
            </div>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Tipe</span>
              <select
                value={editType}
                onChange={(e) => {
                  const next = e.target.value as typeof editType;
                  setEditType(next);
                  if (next !== "transfer") {
                    const first = categories.find((c) => c.type === next);
                    if (first && !categories.some((c) => c.id === editCategoryId && c.type === next)) {
                      setEditCategoryId(first.id);
                    }
                    setEditSplits([]);
                    setEditSplitMode(false);
                  }
                }}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
              >
                <option value="expense">Pengeluaran</option>
                <option value="income">Pemasukan</option>
                <option value="transfer">Transfer</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Nominal (Rp)</span>
              <input type="number" min="1" required autoFocus value={editAmount} onChange={(e) => setEditAmount(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular focus:border-accent focus:outline-none" />
            </label>
            {editType !== "transfer" && (
              <label className="block">
                <span className="mb-1 block text-label text-text-2">Judul / Toko</span>
                <input type="text" value={editMerchant} onChange={(e) => setEditMerchant(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none" />
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-label text-text-2">Dompet</span>
                <select value={editWalletId} onChange={(e) => setEditWalletId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </label>
              {editType === "transfer" ? (
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Ke Dompet</span>
                  <select value={editToWalletId} onChange={(e) => setEditToWalletId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                    {wallets.filter((w) => w.id !== editWalletId).map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Kategori</span>
                  <select value={editCategoryId} onChange={(e) => setEditCategoryId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                    {categories.filter((c) => c.type === editType).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parentId ? `${categories.find((p) => p.id === c.parentId)?.name ?? ""} › ${c.name}` : c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div>
              <span className="mb-1 block text-label text-text-2">
                Tanggal & Waktu{editOccurredAt ? ` — ${formatDateTimeID(editOccurredAt)}` : ""}
              </span>
              <DateTimeField
                value={editOccurredAt}
                onChange={setEditOccurredAt}
                ariaLabel="Tanggal dan waktu transaksi"
                className="h-12 rounded-tile border border-line bg-surface-2 px-3 text-base"
              />
            </div>
            {editType !== "transfer" && (
              <div>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={editSplitMode}
                    onChange={(e) => {
                      setEditSplitMode(e.target.checked);
                      if (e.target.checked && editSplits.length === 0) {
                        const num = Number(editAmount) || 0;
                        const cats = categories.filter((c) => c.type === editType);
                        setEditSplits([
                          { categoryId: editCategoryId || cats[0]?.id || "", amount: num ? String(Math.round(num / 2)) : "" },
                          { categoryId: cats.find((c) => c.id !== editCategoryId)?.id ?? "", amount: num ? String(Math.round(num - num / 2)) : "" },
                        ]);
                      }
                    }}
                    className="size-4"
                  />
                  Pecah ke beberapa kategori (split)
                </label>
                {editSplitMode && (
                  <div className="mt-2">
                    <SplitEditor
                      splits={editSplits}
                      onChange={setEditSplits}
                      categories={categories.filter((c) => c.type === editType)}
                      totalAmount={Number(editAmount) || 0}
                    />
                  </div>
                )}
              </div>
            )}
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Catatan</span>
              <input type="text" value={editNote} onChange={(e) => setEditNote(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none" />
            </label>
            <div>
              <span className="mb-1 block text-label text-text-2">Tag</span>
              <TagInput tags={editTags} onChange={setEditTags} />
            </div>
            <div>
              <span className="mb-1 block text-label text-text-2">Lampiran Struk</span>
              <AttachmentsPanel transactionId={editTxn.id} />
            </div>
            {editError && <p className="text-caption font-medium text-negative" role="alert">{editError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditTxn(null)} className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2">Batal</button>
              <button type="submit" disabled={savingEdit} className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink">
                {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
