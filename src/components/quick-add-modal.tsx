"use client";

import { useEffect, useState } from "react";
import { X, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Check, Delete, Paperclip, Trash2 } from "lucide-react";
import { useApp } from "./providers";
import { CategoryIcon } from "./category-icon";
import { formatDateTimeID } from "@/lib/format";
import { DateTimeField } from "./date-field";
import { TagInput } from "./tag-input";
import { SplitEditor, type SplitDraft } from "./split-editor";
import { SUPPORTED_TXN_CURRENCIES, convertToBaseAmount } from "@/lib/money-math";
import { enqueueTransaction, newClientId } from "@/lib/offline-queue";
import { formatMoneyText } from "@/lib/format";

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
  parentId?: string | null;
};

const QUICK_AMOUNTS = [15000, 25000, 50000, 100000, 250000];
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "application/pdf"];

export function QuickAddModal() {
  const { quickAddOpen, quickAddDefaultType, closeQuickAdd, triggerRefresh, user, refreshPendingOffline } = useApp();
  const [type, setType] = useState<"expense" | "income" | "transfer">(quickAddDefaultType);
  const [amountStr, setAmountStr] = useState("");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState<SplitDraft[]>([]);
  const [occurredAt, setOccurredAt] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState("");
  const [fxRateStr, setFxRateStr] = useState("");
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  // Transaksi yang sudah tersimpan tetapi lampirannya belum semua terunggah:
  // kirim ulang hanya mengunggah lampiran, tidak menggandakan transaksi.
  const [savedTransactionId, setSavedTransactionId] = useState<string | null>(null);

  useEffect(() => {
    if (!quickAddOpen) return;
    setType(quickAddDefaultType);
    setAmountStr("");
    setMerchant("");
    setNote("");
    setTags([]);
    setSplitMode(false);
    setSplits([]);
    setError("");
    setAttachmentFiles([]);
    setSavedTransactionId(null);
    setCurrency(user?.currency?.trim().toUpperCase() || "IDR");
    setFxRateStr("");
    setOccurredAt(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));

    Promise.all([
      fetch("/api/wallets").then((r) => r.json()),
      fetch("/api/categories").then((r) => r.json()),
    ])
      .then(([wRes, cRes]) => {
        // Cache untuk quick-add offline (dompet/kategori terakhir).
        try {
          localStorage.setItem("duitku_qa_cache", JSON.stringify({ wRes, cRes }));
        } catch {}
        return [wRes, cRes] as const;
      })
      .catch(() => {
        try {
          const cached = JSON.parse(localStorage.getItem("duitku_qa_cache") || "null");
          if (cached?.wRes && cached?.cRes) return [cached.wRes, cached.cRes] as const;
        } catch {}
        return [{ wallets: [] }, { categories: [] }] as const;
      })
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
      });
  }, [quickAddOpen, quickAddDefaultType, user?.currency]);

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

  function handleAttachmentSelect(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError("");
    const incoming = Array.from(list);
    for (const file of incoming) {
      if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
        setError("Lampiran harus JPG, PNG, atau PDF");
        return;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setError("Ukuran lampiran maksimal 5MB per berkas");
        return;
      }
    }
    if (attachmentFiles.length + incoming.length > MAX_ATTACHMENTS) {
      setError(`Maksimal ${MAX_ATTACHMENTS} lampiran per transaksi`);
      return;
    }
    setAttachmentFiles((prev) => [...prev, ...incoming]);
  }

  /** Unggah lampiran terpilih ke transaksi yang baru tersimpan. */
  async function uploadAttachments(transactionId: string): Promise<boolean> {
    const remaining = [...attachmentFiles];
    for (const file of attachmentFiles) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("read"));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64: dataUrl,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAttachmentFiles(remaining);
        setError(
          `Transaksi sudah tersimpan, tetapi lampiran "${file.name}" gagal diunggah: ${data?.error || `server ${res.status}`}. Tekan tombol di bawah untuk mencoba unggah lagi, atau hapus lampiran lalu tutup.`
        );
        return false;
      }
      remaining.shift();
    }
    setAttachmentFiles([]);
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (savedTransactionId) {
      setSubmitting(true);
      try {
        if (await uploadAttachments(savedTransactionId)) {
          triggerRefresh();
          closeQuickAdd();
        }
      } catch {
        setError("Transaksi sudah tersimpan, tetapi unggah lampiran gagal karena jaringan. Coba lagi.");
      } finally {
        setSubmitting(false);
      }
      return;
    }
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

    const baseCurrency = (user?.currency || "IDR").trim().toUpperCase();
    const txnCurrency = (currency || baseCurrency).toUpperCase();
    const isForeign = txnCurrency !== baseCurrency;
    const fxRate = Number(fxRateStr.replace(",", "."));
    if (isForeign && !(fxRate > 0)) {
      setError(`Isi kurs ${txnCurrency} ke ${baseCurrency} (berapa ${baseCurrency} per 1 ${txnCurrency})`);
      return;
    }
    const baseAmount = isForeign ? convertToBaseAmount(num, fxRate) : num;

    let splitPayload: { categoryId: string; amount: number }[] | undefined;
    if (splitMode && type !== "transfer") {
      const cleaned = splits
        .map((sp) => ({ categoryId: sp.categoryId, amount: Number(sp.amount) || 0 }))
        .filter((sp) => sp.categoryId && sp.amount > 0);
      if (cleaned.length < 2) {
        setError("Split membutuhkan minimal 2 kategori dengan nominal");
        return;
      }
      const total = cleaned.reduce((sum, sp) => sum + sp.amount, 0);
      if (Math.abs(total - baseAmount) > 0.01) {
        setError(
          isForeign
            ? `Jumlah split (dalam ${baseCurrency}) harus sama dengan nominal terkonversi ${formatMoneyText(baseAmount, baseCurrency)}`
            : "Jumlah split harus sama dengan nominal transaksi"
        );
        return;
      }
      splitPayload = cleaned;
    }

    const payload = {
      type,
      amount: num,
      currency: txnCurrency,
      fxRate: isForeign ? fxRate : undefined,
      clientId: newClientId(),
      walletId,
      toWalletId: type === "transfer" ? toWalletId : null,
      categoryId: type === "transfer" ? null : categoryId,
      occurredAt: new Date(occurredAt).toISOString(),
      merchant: type === "transfer" ? null : merchant.trim() || null,
      note: note.trim() || null,
      tags,
      splits: splitPayload,
    };
    const rememberDefaults = () => {
      localStorage.setItem("duitku_last_wallet", walletId);
      if (type !== "transfer" && categoryId) {
        localStorage.setItem(`duitku_last_cat_${type}`, categoryId);
      }
    };
    setSubmitting(true);
    try {
      if (!navigator.onLine && attachmentFiles.length > 0) {
        setError("Lampiran struk butuh koneksi internet. Sambungkan internet, atau hapus lampiran untuk menyimpan transaksi secara offline.");
        return;
      }
      if (!navigator.onLine) {
        await enqueueTransaction(payload);
        await refreshPendingOffline();
        rememberDefaults();
        closeQuickAdd();
        return;
      }
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Gagal menyimpan transaksi");
        return;
      }
      rememberDefaults();
      const transactionId = data?.transaction?.id ? String(data.transaction.id) : null;
      if (attachmentFiles.length > 0) {
        if (!transactionId) {
          setError("Transaksi tersimpan, tetapi lampiran belum terunggah. Buka transaksi tersebut untuk menambahkan struk.");
          triggerRefresh();
          return;
        }
        setSavedTransactionId(transactionId);
        if (!(await uploadAttachments(transactionId))) {
          triggerRefresh();
          return;
        }
      }
      triggerRefresh();
      closeQuickAdd();
    } catch {
      if (attachmentFiles.length > 0 && !savedTransactionId) {
        setError("Terjadi kesalahan jaringan. Transaksi dengan lampiran tidak dimasukkan antrean offline; coba simpan lagi saat koneksi stabil.");
        return;
      }
      // Gagal jaringan: simpan ke antrean offline IndexedDB; terkirim
      // otomatis saat online (banner status menunggu sinkron tampil).
      try {
        await enqueueTransaction(payload);
        await refreshPendingOffline();
        rememberDefaults();
        closeQuickAdd();
      } catch {
        setError("Terjadi kesalahan jaringan dan antrean offline tidak tersedia di perangkat ini");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs animate-backdrop-in sm:items-center sm:p-4"
      onClick={closeQuickAdd}
    >
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-sheet bg-surface p-5 pb-safe shadow-sheet animate-sheet-up sm:rounded-sheet sm:p-6 dark:border dark:border-line"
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
          {/* Amount + mata uang + keypad */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-label font-medium text-text-2">
                Nominal ({currency || user?.currency || "IDR"})
              </label>
              <button
                type="button"
                onClick={() => setKeypadOpen((v) => !v)}
                aria-expanded={keypadOpen}
                className="rounded-full bg-surface-2 px-3 py-1 text-caption font-semibold text-text-2 hover:text-text"
              >
                {keypadOpen ? "Sembunyikan keypad" : "Keypad"}
              </button>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg font-semibold text-text-2">
                  {(currency || "IDR") === "IDR" ? "Rp" : currency}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  autoFocus
                  placeholder="0"
                  aria-label="Nominal transaksi"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="h-14 w-full rounded-tile border border-line bg-surface-2 pl-14 pr-4 text-2xl font-semibold tabular focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
                />
              </div>
              <select
                value={currency || user?.currency || "IDR"}
                onChange={(e) => setCurrency(e.target.value)}
                aria-label="Mata uang transaksi"
                className="h-14 w-24 shrink-0 rounded-tile border border-line bg-surface px-2 text-base font-semibold focus:border-accent focus:outline-none"
              >
                {Array.from(
                  new Set([
                    (user?.currency || "IDR").trim().toUpperCase(),
                    ...SUPPORTED_TXN_CURRENCIES,
                  ])
                ).map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            {(currency || "IDR").toUpperCase() !==
              (user?.currency || "IDR").trim().toUpperCase() && (
              <div className="mt-2 rounded-tile bg-surface-2 p-3">
                <label className="mb-1 block text-label font-medium text-text-2">
                  Kurs: 1 {currency} = berapa {(user?.currency || "IDR").trim().toUpperCase()}?
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="mis. 16000"
                  value={fxRateStr}
                  onChange={(e) => setFxRateStr(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface px-3.5 text-base tabular focus:border-accent focus:outline-none"
                />
                <p className="mt-1.5 text-caption text-text-2">
                  {Number(amountStr) > 0 && Number(fxRateStr.replace(",", ".")) > 0
                    ? `Tercatat di saldo & laporan sebagai ${formatMoneyText(
                        convertToBaseAmount(
                          Number(amountStr),
                          Number(fxRateStr.replace(",", "."))
                        ),
                        (user?.currency || "IDR").trim().toUpperCase()
                      )} (nominal asal ${currency} ${Number(amountStr).toLocaleString("id-ID")} tetap tersimpan).`
                    : "Nominal akan dikonversi ke mata uang utama untuk saldo dan laporan; nominal asal tetap tersimpan."}
                </p>
              </div>
            )}
            {keypadOpen && (
              <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Keypad nominal">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "back"].map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      aria-label={key === "back" ? "Hapus digit terakhir" : `Digit ${key}`}
                      onClick={() => {
                        if (key === "back") {
                          setAmountStr((v) => v.slice(0, -1));
                        } else {
                          setAmountStr((v) => {
                            const next = (v === "0" ? "" : v) + key;
                            return next.replace(/^0+(?=\d)/, "").slice(0, 15);
                          });
                        }
                      }}
                      className="flex h-12 items-center justify-center rounded-tile bg-surface-2 text-xl font-semibold tabular transition active:scale-95"
                    >
                      {key === "back" ? <Delete className="size-5" /> : key}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setAmountStr("")}
                  className="col-span-3 h-10 rounded-tile text-sm font-medium text-text-2 hover:bg-surface-2"
                >
                  Hapus nominal
                </button>
              </div>
            )}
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
                        {c.parentId
                          ? `${categories.find((p) => p.id === c.parentId)?.name ?? ""} › ${c.name}`
                          : c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {type !== "transfer" && (
            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={splitMode}
                  onChange={(e) => {
                    setSplitMode(e.target.checked);
                    if (e.target.checked && splits.length === 0) {
                      const num = Number(amountStr) || 0;
                      setSplits([
                        { categoryId, amount: num ? String(Math.round(num / 2)) : "" },
                        {
                          categoryId:
                            filteredCategories.find((c) => c.id !== categoryId)?.id ?? "",
                          amount: num ? String(Math.round(num - num / 2)) : "",
                        },
                      ]);
                    }
                  }}
                  className="size-4"
                />
                Pecah ke beberapa kategori (split)
              </label>
              {splitMode && (
                <div className="mt-2">
                  <SplitEditor
                    splits={splits}
                    onChange={setSplits}
                    categories={filteredCategories}
                    totalAmount={
                      (currency || "IDR").toUpperCase() !==
                      (user?.currency || "IDR").trim().toUpperCase()
                        ? convertToBaseAmount(
                            Number(amountStr) || 0,
                            Number(fxRateStr.replace(",", ".")) || 0
                          )
                        : Number(amountStr) || 0
                    }
                  />
                  <p className="mt-1 text-caption text-text-2">
                    Anggaran & laporan menghitung per kategori split; saldo
                    dompet berubah sekali sebesar nominal total.
                  </p>
                </div>
              )}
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

          <div>
            <label className="mb-1 block text-label font-medium text-text-2">
              Tag (opsional)
            </label>
            <TagInput tags={tags} onChange={setTags} />
          </div>

          <div>
            <label className="mb-1 block text-label font-medium text-text-2">
              Lampiran struk (opsional, maks {MAX_ATTACHMENTS})
            </label>
            {attachmentFiles.length > 0 && (
              <ul className="mb-2 space-y-1.5">
                {attachmentFiles.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="flex items-center gap-2 rounded-tile bg-surface-2 px-3 py-2 text-sm"
                  >
                    <Paperclip className="size-4 shrink-0 text-text-2" />
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <span className="shrink-0 text-caption text-text-2">
                      {file.size >= 1024 * 1024
                        ? `${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
                        : `${Math.max(1, Math.round(file.size / 1024))} KB`}
                    </span>
                    <button
                      type="button"
                      aria-label={`Hapus lampiran ${file.name}`}
                      onClick={() =>
                        setAttachmentFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="grid size-8 shrink-0 place-items-center rounded-full text-negative hover:bg-negative/10"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {attachmentFiles.length < MAX_ATTACHMENTS && (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-tile border border-dashed border-line px-4 py-3 text-sm font-medium text-text-2 hover:text-text">
                <Paperclip className="size-4" />
                Tambah struk (JPG/PNG/PDF, maks 5MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAttachmentSelect(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            <p className="mt-1 text-caption text-text-2">
              Lampiran terunggah otomatis setelah transaksi tersimpan.
            </p>
          </div>

          {error && <p className="text-caption font-medium text-negative" role="alert">{error}</p>}

          <button
            type="submit"
            disabled={submitting || (type === "transfer" && wallets.length < 2)}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-on-ink transition active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-ink"
          >
            <Check className="size-4" />
            {submitting ? "Menyimpan..." : savedTransactionId ? "Unggah Lampiran Lagi" : "Simpan Transaksi"}
          </button>
        </form>
      </div>
    </div>
  );
}
