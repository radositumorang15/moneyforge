"use client";

import { useEffect, useState } from "react";
import { X, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Check } from "lucide-react";
import { useApp } from "./providers";
import { CategoryIcon } from "./category-icon";
import { formatDateTimeID } from "@/lib/format";
import { DateTimeField } from "./date-field";

type WalletOption = {
  id: string;
  name: string;
  type: string;
  balance: number;
};

type CategoryOption = {
  id: string;
  type: "income" | "expense";
  name: string;
  icon: string;
  color: string;
};

const QUICK_AMOUNTS = [15000, 25000, 50000, 100000, 250000];

export function QuickAddModal() {
  const { quickAddOpen, quickAddDefaultType, closeQuickAdd, triggerRefresh } = useApp();
  const [type, setType] = useState<"expense" | "income" | "transfer">(quickAddDefaultType);
  const [amountStr, setAmountStr] = useState("");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [occurredAt, setOccurredAt] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!quickAddOpen) return;
    setType(quickAddDefaultType);
    setAmountStr("");
    setMerchant("");
    setNote("");
    setError("");
    setOccurredAt(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));

    Promise.all([
      fetch("/api/wallets").then((r) => r.json()),
      fetch("/api/categories").then((r) => r.json()),
    ])
      .then(([wRes, cRes]) => {
        const wList: WalletOption[] = wRes.wallets ?? [];
        const cList: CategoryOption[] = cRes.categories ?? [];
        setWallets(wList);
        setCategories(cList);

        const lastWallet = localStorage.getItem("duitku_last_wallet");
        const validWallet = wList.find((w) => w.id === lastWallet) ?? wList[0];
        if (validWallet) setWalletId(validWallet.id);
        if (wList.length > 1) {
          const second = wList.find((w) => w.id !== validWallet?.id) ?? wList[1];
          setToWalletId(second.id);
        } else {
          setToWalletId("");
        }

        const filteredCats = cList.filter(
          (c) => c.type === (quickAddDefaultType === "income" ? "income" : "expense")
        );
        const lastCat = localStorage.getItem(`duitku_last_cat_${quickAddDefaultType}`);
        const validCat = filteredCats.find((c) => c.id === lastCat) ?? filteredCats[0];
        if (validCat) setCategoryId(validCat.id);
      })
      .catch(() => {});
  }, [quickAddOpen, quickAddDefaultType]);

  // Update selected category when switching between income & expense
  useEffect(() => {
    if (type === "transfer") return;
    const filtered = categories.filter((c) => c.type === type);
    if (filtered.length > 0 && !filtered.some((c) => c.id === categoryId)) {
      const lastCat = localStorage.getItem(`duitku_last_cat_${type}`);
      const match = filtered.find((c) => c.id === lastCat) ?? filtered[0];
      setCategoryId(match.id);
    }
  }, [type, categories, categoryId]);

  if (!quickAddOpen) return null;

  const filteredCategories = categories.filter((c) => c.type === type);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const num = Number(amountStr.replace(/[^\d.]/g, ""));
    if (!num || num <= 0) {
      setError("Masukkan nominal lebih dari 0");
      return;
    }
    if (!walletId) {
      setError("Pilih dompet terlebih dahulu");
      return;
    }
    if (type === "transfer" && (wallets.length < 2 || !toWalletId || toWalletId === walletId)) {
      setError("Transfer membutuhkan dompet kedua yang berbeda. Tambahkan dompet lain terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          amount: num,
          walletId,
          toWalletId: type === "transfer" ? toWalletId : null,
          categoryId: type === "transfer" ? null : categoryId,
          occurredAt: new Date(occurredAt).toISOString(),
          merchant: type === "transfer" ? null : merchant.trim() || null,
          note: note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan transaksi");
        return;
      }
      localStorage.setItem("duitku_last_wallet", walletId);
      if (type !== "transfer" && categoryId) {
        localStorage.setItem(`duitku_last_cat_${type}`, categoryId);
      }
      triggerRefresh();
      closeQuickAdd();
    } catch {
      setError("Terjadi kesalahan jaringan");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={closeQuickAdd}
    >
      <div
        className="w-full max-w-lg rounded-t-sheet bg-surface p-5 pb-safe shadow-sheet sm:rounded-sheet sm:p-6 dark:border dark:border-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold tracking-[-0.01em]">
            Catat Transaksi
          </h2>
          <button
            type="button"
            onClick={closeQuickAdd}
            className="grid size-10 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
            aria-label="Tutup"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Segmented Type Tabs */}
        <div className="mb-4 flex rounded-full bg-surface-2 p-1" role="tablist">
          {(
            [
              { id: "expense", label: "Pengeluaran", icon: ArrowUpRight },
              { id: "income", label: "Pemasukan", icon: ArrowDownLeft },
              { id: "transfer", label: "Transfer", icon: ArrowLeftRight },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = type === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setType(tab.id)}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition ${
                  active
                    ? "bg-ink text-on-ink shadow-xs dark:bg-white dark:text-ink"
                    : "text-text-2 hover:text-text"
                }`}
              >
                <Icon className="size-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Amount */}
          <div>
            <label className="mb-1 block text-label font-medium text-text-2">
              Nominal (Rp)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-xl font-semibold text-text-2">
                Rp
              </span>
              <input
                type="number"
                inputMode="numeric"
                autoFocus
                placeholder="0"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="h-14 w-full rounded-tile border border-line bg-surface-2 pl-12 pr-4 text-2xl font-semibold tabular focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountStr(String((Number(amountStr) || 0) + amt))}
                  className="rounded-full bg-surface-2 px-3 py-1 text-caption font-medium text-text-2 hover:bg-ember-100 hover:text-ember-700 dark:hover:bg-ember-950 dark:hover:text-ember-300"
                >
                  +{amt / 1000}rb
                </button>
              ))}
            </div>
          </div>

          {/* Wallet(s) */}
          <div className={`grid gap-3 ${type === "transfer" ? "grid-cols-2" : "grid-cols-1"}`}>
            <div>
              <label className="mb-1 block text-label font-medium text-text-2">
                {type === "transfer" ? "Dari Dompet" : "Dompet"}
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base focus:border-accent focus:outline-none"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            {type === "transfer" && (
              <div>
                <label className="mb-1 block text-label font-medium text-text-2">
                  Ke Dompet
                </label>
                <select
                  value={toWalletId}
                  disabled={wallets.length < 2}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface px-3.5 text-base focus:border-accent focus:outline-none"
                >
                  {wallets
                    .filter((w) => w.id !== walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {type === "transfer" && wallets.length < 2 && (
            <p className="rounded-tile bg-warning/15 p-3.5 text-sm text-text" role="alert">
              Transfer antar dompet membutuhkan minimal dua dompet. Kamu baru punya{" "}
              {wallets.length} dompet — tambahkan dompet kedua di menu Dompet terlebih
              dahulu.
            </p>
          )}

          {/* Categories */}
          {type !== "transfer" && (
            <div>
              <label className="mb-1.5 block text-label font-medium text-text-2">
                Kategori
              </label>
              <div className="grid max-h-36 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                {filteredCategories.map((c) => {
                  const selected = c.id === categoryId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoryId(c.id)}
                      className={`flex flex-col items-center gap-1 rounded-tile p-2.5 text-center transition ${
                        selected
                          ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                          : "bg-surface-2 text-text hover:bg-ember-50 dark:hover:bg-white/10"
                      }`}
                    >
                      <CategoryIcon name={c.icon} className="size-4" />
                      <span className="line-clamp-1 text-[11px] font-medium">
                        {c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Judul + Tanggal (judul disembunyikan pada transfer) */}
          <div className={`grid grid-cols-1 gap-3 ${type === "transfer" ? "" : "sm:grid-cols-2"}`}>
            {type !== "transfer" && (
            <div>
              <label className="mb-1 block text-label font-medium text-text-2">
                Judul / Toko
              </label>
              <input
                type="text"
                placeholder="mis. Kopi Kenangan, Indomaret"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface px-4 text-base focus:border-accent focus:outline-none"
              />
            </div>
            )}
            <div>
              <label className="mb-1 block text-label font-medium text-text-2">
                Tanggal & Waktu{occurredAt ? ` — ${formatDateTimeID(occurredAt)}` : ""}
              </label>
              <DateTimeField
                value={occurredAt}
                onChange={setOccurredAt}
                ariaLabel="Tanggal dan waktu transaksi"
                className="h-12 rounded-tile border border-line bg-surface px-3 text-base"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="mb-1 block text-label font-medium text-text-2">
              Catatan (opsional)
            </label>
            <input
              type="text"
              placeholder="Tambahkan catatan singkat..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface px-4 text-base focus:border-accent focus:outline-none"
            />
          </div>

          {error && <p className="text-caption font-medium text-negative">{error}</p>}

          <button
            type="submit"
            disabled={submitting || (type === "transfer" && wallets.length < 2)}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
          >
            <Check className="size-4" />
            {submitting ? "Menyimpan..." : "Simpan Transaksi"}
          </button>
        </form>
      </div>
    </div>
  );
}
