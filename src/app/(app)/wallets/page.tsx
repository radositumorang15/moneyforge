"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  RefreshCw,
  Archive,
  Landmark,
  Smartphone,
  Wallet,
  CreditCard,
  Pencil,
  ArchiveRestore,
  X,
} from "lucide-react";
import { Money } from "@/components/money";
import { useApp } from "@/components/providers";
import { getCached, setCached } from "@/lib/swr-cache";

type WalletRow = {
  id: string;
  type: "cash" | "bank" | "ewallet" | "credit_card" | "other";
  name: string;
  balance: number;
  includeInTotal: boolean;
  creditLimit: number | null;
  statementDay: number | null;
  dueDay: number | null;
  cardLast4: string | null;
  accountNumber?: string | null;
};

const TYPE_LABELS: Record<string, string> = {
  bank: "Rekening Bank",
  ewallet: "Dompet Digital",
  cash: "Tunai",
  credit_card: "Kartu Kredit",
  other: "Lainnya",
};

const inputCls =
  "h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none";

export default function WalletsPage() {
  const { triggerRefresh } = useApp();
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [archivedWallets, setArchivedWallets] = useState<WalletRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletRow["type"]>("bank");
  const [openingBalance, setOpeningBalance] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [creditLimit, setCreditLimit] = useState("");
  const [statementDay, setStatementDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);

  // Dialog rekonsiliasi (pengganti prompt)
  const [reconcileWallet, setReconcileWallet] = useState<WalletRow | null>(null);
  const [actualBalance, setActualBalance] = useState("");
  const [savingReconcile, setSavingReconcile] = useState(false);
  const [reconcileError, setReconcileError] = useState("");

  // Dialog edit dompet
  const [editWallet, setEditWallet] = useState<WalletRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<WalletRow["type"]>("bank");
  const [editAccountNumber, setEditAccountNumber] = useState("");
  const [editCardLast4, setEditCardLast4] = useState("");
  const [editInclude, setEditInclude] = useState(true);
  const [editCreditLimit, setEditCreditLimit] = useState("");
  const [editStatementDay, setEditStatementDay] = useState("");
  const [editDueDay, setEditDueDay] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const load = useCallback(async () => {
    const cacheKey = "wallets:archived=1";
    const cached = getCached<{ wallets: WalletRow[]; archivedWallets: WalletRow[] }>(cacheKey);
    if (cached) {
      setWallets(cached.wallets);
      setArchivedWallets(cached.archivedWallets);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setLoadError("");
    try {
      const res = await fetch("/api/wallets?archived=1");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const nextWallets = data.wallets ?? [];
      const nextArchived = data.archivedWallets ?? [];
      setWallets(nextWallets);
      setArchivedWallets(nextArchived);
      setCached(cacheKey, { wallets: nextWallets, archivedWallets: nextArchived });
    } catch {
      if (!cached) {
        setLoadError("Gagal memuat daftar dompet. Periksa koneksi lalu coba lagi.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setAddError("");
    if (type === "credit_card" && creditLimit && Number(creditLimit) < 0) {
      setAddError("Limit kartu kredit tidak boleh negatif.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          type,
          openingBalance: Number(openingBalance) || 0,
          includeInTotal,
          accountNumber: accountNumber.trim() || null,
          creditLimit:
            type === "credit_card" && creditLimit ? Number(creditLimit) : null,
          statementDay:
            type === "credit_card" && statementDay ? Number(statementDay) : null,
          dueDay: type === "credit_card" && dueDay ? Number(dueDay) : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddError(data.error || "Gagal menambah dompet.");
        return;
      }
      setName("");
      setOpeningBalance("");
      setAccountNumber("");
      setCreditLimit("");
      setStatementDay("");
      setDueDay("");
      triggerRefresh();
      load();
    } catch {
      setAddError("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  async function submitReconcile(e: React.FormEvent) {
    e.preventDefault();
    if (!reconcileWallet) return;
    const num = Number(actualBalance);
    if (actualBalance.trim() === "" || Number.isNaN(num)) return;
    setSavingReconcile(true);
    setReconcileError("");
    try {
      const res = await fetch(`/api/wallets/${reconcileWallet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reconcileBalance: num }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setReconcileError(data.error || "Gagal melakukan rekonsiliasi saldo.");
        return;
      }
      setReconcileWallet(null);
      setActualBalance("");
      triggerRefresh();
      load();
    } catch {
      setReconcileError("Terjadi kesalahan jaringan saat rekonsiliasi.");
    } finally {
      setSavingReconcile(false);
    }
  }

  function openEdit(w: WalletRow) {
    setEditWallet(w);
    setEditName(w.name);
    setEditType(w.type);
    setEditAccountNumber(w.accountNumber ?? "");
    setEditCardLast4(w.cardLast4 ?? "");
    setEditInclude(w.includeInTotal);
    setEditCreditLimit(w.creditLimit != null ? String(Math.round(w.creditLimit)) : "");
    setEditStatementDay(w.statementDay != null ? String(w.statementDay) : "");
    setEditDueDay(w.dueDay != null ? String(w.dueDay) : "");
    setEditError("");
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editWallet || !editName.trim()) return;
    if (editCardLast4 && !/^\d{4}$/.test(editCardLast4)) {
      setEditError("4 digit terakhir harus tepat 4 angka.");
      return;
    }
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await fetch(`/api/wallets/${editWallet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          type: editType,
          includeInTotal: editInclude,
          cardLast4: editCardLast4 || null,
          accountNumber: editAccountNumber.trim() || null,
          creditLimit:
            editType === "credit_card" && editCreditLimit
              ? Number(editCreditLimit)
              : null,
          statementDay:
            editType === "credit_card" && editStatementDay
              ? Number(editStatementDay)
              : null,
          dueDay:
            editType === "credit_card" && editDueDay ? Number(editDueDay) : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEditError(data.error || "Gagal menyimpan perubahan dompet.");
        return;
      }
      setEditWallet(null);
      triggerRefresh();
      load();
    } catch {
      setEditError("Terjadi kesalahan jaringan.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function restoreWallet(w: WalletRow) {
    const res = await fetch(`/api/wallets/${w.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: false }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setLoadError(data.error || "Gagal memulihkan dompet.");
      return;
    }
    triggerRefresh();
    load();
  }

  async function archiveWallet(w: WalletRow) {
    if (!confirm(`Arsipkan dompet "${w.name}"? Dompet tidak akan tampil di daftar aktif.`))
      return;
    await fetch(`/api/wallets/${w.id}`, { method: "DELETE" });
    triggerRefresh();
    load();
  }

  const total = wallets.filter((w) => w.includeInTotal).reduce((s, w) => s + w.balance, 0);
  const reconcileDiff =
    reconcileWallet && actualBalance.trim() !== "" && !Number.isNaN(Number(actualBalance))
      ? Number(actualBalance) - reconcileWallet.balance
      : null;

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <p className="text-caption text-white/80">Total Saldo Semua Dompet Aktif</p>
        {loading ? (
          <div className="mt-2 h-10 w-52 animate-pulse rounded-tile bg-white/20" aria-label="Memuat total saldo" />
        ) : (
          <Money value={total} className="mt-1 block text-balance sm:text-5xl" />
        )}
        <p className="mt-1 text-sm text-white/80">
          {loading
            ? "Memuat dompet…"
            : `${wallets.length} dompet terhubung · Saldo dihitung otomatis dari transaksi`}
        </p>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-8">
          {loadError ? (
            <div className="rounded-tile bg-negative/10 p-6 text-center text-sm text-negative" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={load}
                className="mt-3 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
              >
                Coba lagi
              </button>
            </div>
          ) : loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Memuat dompet">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-40 animate-pulse rounded-card bg-surface-2" />
              ))}
            </div>
          ) : wallets.length === 0 ? (
            <div className="rounded-card bg-surface-2 p-10 text-center">
              <p className="text-base font-semibold">Belum ada dompet</p>
              <p className="mt-1 text-sm text-text-2">
                Tambahkan dompet pertamamu — rekening bank, dompet digital, atau tunai —
                lewat formulir di samping untuk mulai mencatat transaksi.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {wallets.map((w) => {
                const Icon =
                  w.type === "bank"
                    ? Landmark
                    : w.type === "ewallet"
                    ? Smartphone
                    : w.type === "credit_card"
                    ? CreditCard
                    : Wallet;
                return (
                  <div
                    key={w.id}
                    className="@container relative overflow-hidden rounded-card bg-gradient-to-br from-[#1C1C1F] via-[#0A0A0A] to-[#161618] p-5 text-white shadow-card dark:ring-1 dark:ring-white/10 dark:shadow-none"
                  >
                    <div className="pointer-events-none absolute -right-8 -bottom-8 size-32 rounded-full bg-ember-500/20 blur-2xl" />
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10">
                          <Icon className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold" title={w.name}>{w.name}</p>
                          <p className="truncate text-[11px] text-white/60">
                            {TYPE_LABELS[w.type]} {!w.includeInTotal && "· Dikecualikan"}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReconcileWallet(w);
                            setReconcileError("");
                            setActualBalance(String(Math.round(w.balance)));
                          }}
                          title="Rekonsiliasi saldo"
                          aria-label={`Rekonsiliasi saldo ${w.name}`}
                          className="grid size-10 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 sm:size-8"
                        >
                          <RefreshCw className="size-4 sm:size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(w)}
                          title="Edit dompet"
                          aria-label={`Edit dompet ${w.name}`}
                          className="grid size-10 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 sm:size-8"
                        >
                          <Pencil className="size-4 sm:size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => archiveWallet(w)}
                          title="Arsipkan dompet"
                          aria-label={`Arsipkan dompet ${w.name}`}
                          className="grid size-10 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-negative/80 sm:size-8"
                        >
                          <Archive className="size-4 sm:size-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-5">
                      <Money value={w.balance} className="text-2xl" prefixClassName="text-white/55" />
                    </div>
                    <p className="mt-3 text-xs tabular tracking-widest text-white/50">
                      {w.accountNumber ? `No. rek. ${w.accountNumber}` : `•••• ${w.cardLast4 ?? "0000"}`}
                    </p>
                    {w.type === "credit_card" && (
                      <div className="mt-3 space-y-1.5 text-xs text-white/80">
                        <p>
                          Tagihan berjalan:{" "}
                          <Money value={Math.max(0, -w.balance)} className="font-semibold text-white" />
                          {w.creditLimit != null && (
                            <>
                              {" "}dari limit{" "}
                              <Money value={w.creditLimit} className="font-semibold text-white" />
                              {" "}(sisa limit{" "}
                              <Money value={Math.max(0, w.creditLimit + Math.min(0, w.balance))} className="font-semibold text-white" />)
                            </>
                          )}
                        </p>
                        {w.creditLimit != null && w.creditLimit > 0 && (
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                            <div
                              className={`h-full rounded-full ${-w.balance / w.creditLimit >= 0.9 ? "bg-negative" : -w.balance / w.creditLimit >= 0.7 ? "bg-warning" : "bg-positive"}`}
                              style={{ width: `${Math.min(100, Math.max(0, (-w.balance / w.creditLimit) * 100))}%` }}
                            />
                          </div>
                        )}
                        <p>
                          {w.statementDay ? `Tanggal cetak tagihan: ${w.statementDay}` : "Tanggal cetak tagihan belum diatur"}
                          {" · "}
                          {w.dueDay ? `Jatuh tempo: tanggal ${w.dueDay}` : "Jatuh tempo belum diatur"}
                        </p>
                        <p className="text-white/60">
                          Saldo minus berarti tagihan yang harus dibayar; catat
                          pembayaran sebagai transfer dari dompet lain ke kartu ini.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {archivedWallets.length > 0 && (
          <section className="space-y-3 lg:col-span-8">
            <h2 className="text-lg font-semibold">Dompet Terarsip</h2>
            <ul className="divide-y divide-line rounded-tile bg-surface-2 px-4 md:bg-surface md:shadow-card dark:md:border dark:md:border-line">
              {archivedWallets.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="truncate text-sm font-semibold" title={w.name}>{w.name}</p>
                    <p className="text-caption text-text-2">
                      {TYPE_LABELS[w.type]} · saldo <Money value={w.balance} className="text-text" />
                    </p>
                  </div>
                  <button type="button" onClick={() => restoreWallet(w)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-xs font-semibold text-text md:bg-surface-2">
                    <ArchiveRestore className="size-3.5" /> Pulihkan
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Tambah Dompet</h2>
          <form onSubmit={addWallet} className="space-y-3.5">
            <input
              required
              aria-label="Nama dompet"
              placeholder="Nama dompet (mis. GoPay, BCA, Tunai)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
            />
            <select
              aria-label="Jenis dompet"
              value={type}
              onChange={(e) => setType(e.target.value as WalletRow["type"])}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
            >
              {Object.entries(TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="number"
              aria-label="Saldo awal (Rp)"
              placeholder="Saldo awal (Rp)"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className={`${inputCls} tabular`}
            />
            <input
              type="text"
              inputMode="numeric"
              aria-label="Nomor rekening (opsional)"
              placeholder="Nomor rekening (opsional)"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className={`${inputCls} tabular`}
            />
            {type === "credit_card" && (
              <>
                <input
                  type="number"
                  min={0}
                  aria-label="Limit kartu kredit (Rp)"
                  placeholder="Limit kartu kredit (Rp)"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className={`${inputCls} tabular`}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={31}
                    aria-label="Tanggal cetak tagihan"
                    placeholder="Tgl cetak (1-31)"
                    value={statementDay}
                    onChange={(e) => setStatementDay(e.target.value)}
                    className={`${inputCls} tabular`}
                  />
                  <input
                    type="number"
                    min={1}
                    max={31}
                    aria-label="Tanggal jatuh tempo"
                    placeholder="Jatuh tempo (1-31)"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className={`${inputCls} tabular`}
                  />
                </div>
                <p className="text-caption text-text-2">
                  Saldo awal kartu kredit: isi negatif bila sudah ada tagihan
                  (mis. -1500000), atau 0 bila belum ada tagihan.
                </p>
              </>
            )}
            {addError && (
              <p className="text-caption font-medium text-negative" role="alert">{addError}</p>
            )}
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input
                type="checkbox"
                checked={includeInTotal}
                onChange={(e) => setIncludeInTotal(e.target.checked)}
                className="size-4 accent-accent"
              />
              Hitung dalam total saldo
            </label>
            <button
              type="submit"
              disabled={saving}
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" />
              {saving ? "Menyimpan..." : "Tambah Dompet"}
            </button>
          </form>
        </section>
      </div>

      {/* Dialog rekonsiliasi */}
      {reconcileWallet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setReconcileWallet(null)}
        >
          <form
            onSubmit={submitReconcile}
            className="w-full max-w-md space-y-4 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Rekonsiliasi saldo ${reconcileWallet.name}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Rekonsiliasi Saldo</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setReconcileWallet(null)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-1.5 rounded-tile bg-surface-2 p-4 text-sm">
              <p className="flex justify-between">
                <span className="text-text-2">Dompet</span>
                <span className="font-semibold">{reconcileWallet.name}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-text-2">Saldo tercatat di aplikasi</span>
                <Money value={reconcileWallet.balance} />
              </p>
              {reconcileDiff !== null && (
                <p className="flex justify-between">
                  <span className="text-text-2">Selisih penyesuaian</span>
                  <Money
                    value={reconcileDiff}
                    showPlus
                    className={reconcileDiff === 0 ? "text-text-2" : reconcileDiff > 0 ? "text-positive" : "text-negative"}
                  />
                </p>
              )}
            </div>
            <div>
              <label htmlFor="actual-balance" className="mb-1 block text-label text-text-2">
                Saldo aktual saat ini (Rp)
              </label>
              <input
                id="actual-balance"
                type="number"
                inputMode="numeric"
                autoFocus
                value={actualBalance}
                onChange={(e) => setActualBalance(e.target.value)}
                className={`${inputCls} tabular`}
              />
              <p className="mt-1.5 text-caption text-text-2">
                Selisih akan dicatat sebagai transaksi penyesuaian terpisah agar saldo
                aplikasi sama dengan saldo aktual, tanpa masuk laporan dan anggaran.
              </p>
            </div>
            {reconcileError && (
              <p className="rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
                {reconcileError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReconcileWallet(null)}
                className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingReconcile || reconcileDiff === null}
                className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {savingReconcile ? "Menyimpan..." : "Konfirmasi Rekonsiliasi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dialog edit dompet */}
      {editWallet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setEditWallet(null)}
        >
          <form
            onSubmit={submitEdit}
            className="w-full max-w-md space-y-3.5 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Edit dompet ${editWallet.name}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Edit Dompet</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditWallet(null)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
              >
                <X className="size-4" />
              </button>
            </div>
            <div>
              <label htmlFor="edit-wallet-name" className="mb-1 block text-label text-text-2">Nama dompet</label>
              <input
                id="edit-wallet-name"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="edit-wallet-type" className="mb-1 block text-label text-text-2">Jenis dompet</label>
              <select
                id="edit-wallet-type"
                value={editType}
                onChange={(e) => setEditType(e.target.value as WalletRow["type"])}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
              >
                {Object.entries(TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-wallet-account" className="mb-1 block text-label text-text-2">
                Nomor rekening (opsional)
              </label>
              <input
                id="edit-wallet-account"
                type="text"
                inputMode="numeric"
                placeholder="mis. 1234567890"
                value={editAccountNumber}
                onChange={(e) => setEditAccountNumber(e.target.value)}
                className={`${inputCls} tabular`}
              />
            </div>
            <div>
              <label htmlFor="edit-wallet-last4" className="mb-1 block text-label text-text-2">
                4 digit terakhir kartu (opsional)
              </label>
              <input
                id="edit-wallet-last4"
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="mis. 4367"
                value={editCardLast4}
                onChange={(e) => setEditCardLast4(e.target.value.replace(/\D/g, ""))}
                className={`${inputCls} tabular`}
              />
            </div>
            {editType === "credit_card" && (
              <>
                <div>
                  <label htmlFor="edit-wallet-limit" className="mb-1 block text-label text-text-2">
                    Limit kartu kredit (Rp)
                  </label>
                  <input
                    id="edit-wallet-limit"
                    type="number"
                    min={0}
                    placeholder="mis. 10000000"
                    value={editCreditLimit}
                    onChange={(e) => setEditCreditLimit(e.target.value)}
                    className={`${inputCls} tabular`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="edit-wallet-statement" className="mb-1 block text-label text-text-2">
                      Tgl cetak tagihan
                    </label>
                    <input
                      id="edit-wallet-statement"
                      type="number"
                      min={1}
                      max={31}
                      placeholder="1-31"
                      value={editStatementDay}
                      onChange={(e) => setEditStatementDay(e.target.value)}
                      className={`${inputCls} tabular`}
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-wallet-due" className="mb-1 block text-label text-text-2">
                      Tgl jatuh tempo
                    </label>
                    <input
                      id="edit-wallet-due"
                      type="number"
                      min={1}
                      max={31}
                      placeholder="1-31"
                      value={editDueDay}
                      onChange={(e) => setEditDueDay(e.target.value)}
                      className={`${inputCls} tabular`}
                    />
                  </div>
                </div>
              </>
            )}
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input
                type="checkbox"
                checked={editInclude}
                onChange={(e) => setEditInclude(e.target.checked)}
                className="size-4 accent-accent"
              />
              Hitung dalam total saldo
            </label>
            {editError && (
              <p className="text-caption font-medium text-negative" role="alert">
                {editError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditWallet(null)}
                className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit || !editName.trim()}
                className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
