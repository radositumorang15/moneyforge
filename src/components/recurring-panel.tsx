"use client";

import { useCallback, useEffect, useState } from "react";
import { Repeat, Plus, Trash2, X } from "lucide-react";
import { Money } from "./money";
import { formatDateID } from "@/lib/format";
import { RECURRING_FREQUENCY_LABELS } from "@/lib/schedule-math";

type Rule = {
  id: string;
  name: string;
  type: "income" | "expense" | "transfer";
  walletId: string;
  walletName: string | null;
  toWalletId: string | null;
  toWalletName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  merchant: string | null;
  note: string | null;
  frequency: string;
  intervalCount: number;
  nextRunDate: string;
  endDate: string | null;
  lastRunDate: string | null;
  active: boolean;
};

const TYPE_LABELS = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer" };

/** Panel transaksi berulang (FR-T7) di halaman Transaksi. */
export function RecurringPanel({ currency }: { currency: string }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<
    { id: string; name: string; type: string }[]
  >([]);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState<Rule["type"]>("expense");
  const [amount, setAmount] = useState("");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [frequency, setFrequency] = useState("monthly");
  const [intervalCount, setIntervalCount] = useState("1");
  const [nextRunDate, setNextRunDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, wRes, cRes] = await Promise.all([
        fetch("/api/recurring"),
        fetch("/api/wallets"),
        fetch("/api/categories"),
      ]);
      const rData = await rRes.json().catch(() => ({}));
      if (!rRes.ok) {
        setError(rData.error || "Gagal memuat transaksi berulang.");
        setRules([]);
      } else {
        setError("");
        setRules(rData.rules ?? []);
      }
      if (wRes.ok) {
        const w = await wRes.json();
        setWallets(w.wallets ?? []);
        setWalletId((prev) => prev || w.wallets?.[0]?.id || "");
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setCategories(c.categories ?? []);
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat memuat transaksi berulang.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          type,
          amount: Number(amount),
          walletId,
          toWalletId: type === "transfer" ? toWalletId || null : null,
          categoryId: type === "transfer" ? null : categoryId || null,
          frequency,
          intervalCount: Number(intervalCount) || 1,
          nextRunDate,
          endDate: endDate || null,
          active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan aturan berulang.");
        return;
      }
      setShowForm(false);
      setName("");
      setAmount("");
      load();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(rule: Rule) {
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle", id: rule.id, active: !rule.active }),
    });
    if (res.ok) load();
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Gagal mengubah status aturan.");
    }
  }

  async function remove(rule: Rule) {
    if (!confirm(`Hapus aturan berulang "${rule.name}"? Transaksi yang sudah dibuat tetap ada.`)) return;
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id: rule.id }),
    });
    if (res.ok) load();
    else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Gagal menghapus aturan.");
    }
  }

  const typedCategories = categories.filter((c) => c.type === type);
  const inputCls =
    "h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base";

  return (
    <section className="mt-6 rounded-card bg-surface-2 p-4 md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Repeat className="size-5 text-accent" /> Transaksi Berulang
        </h2>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
        >
          {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
          {showForm ? "Tutup" : "Aturan Baru"}
        </button>
      </div>
      <p className="mt-1 text-sm text-text-2">
        Gaji, langganan, atau transfer rutin dibuat otomatis oleh penjadwal
        pada tanggalnya. Pastikan cron aktif (lihat Pengaturan/README).
      </p>

      {error && (
        <p role="alert" className="mt-3 rounded-tile bg-negative/10 p-3.5 text-sm text-negative">
          {error}
        </p>
      )}

      {showForm && (
        <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            required
            placeholder="Nama aturan (mis. Gaji bulanan, Netflix)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
          <input
            required
            type="number"
            min={1}
            step="any"
            placeholder="Nominal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputCls} tabular`}
          />
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Tipe</span>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as Rule["type"]);
                setCategoryId("");
              }}
              className={inputCls}
            >
              {Object.entries(TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Dompet</span>
            <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className={inputCls}>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          {type === "transfer" ? (
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Dompet tujuan</span>
              <select
                required
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
                className={inputCls}
              >
                <option value="">Pilih dompet tujuan</option>
                {wallets.filter((w) => w.id !== walletId).map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Kategori</span>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputCls}>
                <option value="">Tanpa kategori</option>
                {typedCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Frekuensi</span>
              <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className={inputCls}>
                {Object.entries(RECURRING_FREQUENCY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Setiap (interval)</span>
              <input
                type="number"
                min={1}
                max={366}
                value={intervalCount}
                onChange={(e) => setIntervalCount(e.target.value)}
                className={`${inputCls} tabular`}
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Tanggal jalan berikutnya</span>
            <input
              required
              type="date"
              value={nextRunDate}
              onChange={(e) => setNextRunDate(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Berakhir (opsional)</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputCls}
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink sm:col-span-2"
          >
            {saving ? "Menyimpan..." : "Simpan Aturan Berulang"}
          </button>
        </form>
      )}

      {loading ? (
        <div aria-label="Memuat transaksi berulang" className="mt-4 space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-tile bg-surface-2" />
          ))}
        </div>
      ) : rules.length === 0 ? (
        <p className="mt-4 text-sm text-text-2">
          Belum ada aturan berulang. Buat satu untuk gaji atau langganan rutinmu.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-tile bg-surface px-4 py-3 ring-1 ring-line dark:bg-surface-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {rule.name}
                  {!rule.active && (
                    <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-2">
                      Nonaktif
                    </span>
                  )}
                </p>
                <p className="text-caption text-text-2">
                  {TYPE_LABELS[rule.type]} ·{" "}
                  {RECURRING_FREQUENCY_LABELS[rule.frequency as keyof typeof RECURRING_FREQUENCY_LABELS] ?? rule.frequency}
                  {rule.intervalCount > 1 ? ` (setiap ${rule.intervalCount})` : ""} ·{" "}
                  {rule.walletName ?? "Dompet"}
                  {rule.toWalletName ? ` → ${rule.toWalletName}` : ""}
                  {rule.categoryName ? ` · ${rule.categoryName}` : ""} · berikutnya{" "}
                  {formatDateID(rule.nextRunDate)}
                  {rule.endDate ? ` · s.d. ${formatDateID(rule.endDate)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Money value={rule.amount} currency={currency} className="text-sm font-semibold" />
                <button
                  type="button"
                  onClick={() => toggle(rule)}
                  className="h-9 rounded-full bg-surface-2 px-3 text-xs font-semibold text-text-2"
                >
                  {rule.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <button
                  type="button"
                  aria-label={`Hapus aturan ${rule.name}`}
                  onClick={() => remove(rule)}
                  className="grid size-9 place-items-center rounded-full bg-surface-2 text-negative"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
