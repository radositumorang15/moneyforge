"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Plus, Trash2, X } from "lucide-react";
import { Money } from "./money";
import { formatDateID } from "@/lib/format";
import { RECURRING_FREQUENCY_LABELS } from "@/lib/schedule-math";

type Reminder = {
  id: string;
  name: string;
  amount: number;
  frequency: string;
  intervalCount: number;
  nextRunDate: string;
  reminderDays: number;
  endDate: string | null;
  active: boolean;
  assetId: string | null;
  assetSymbol: string | null;
  portfolioId: string | null;
  portfolioName: string | null;
};

/** Panel pengingat setoran rutin / DCA (FR-I11) di halaman Investasi. */
export function DcaPanel({
  currency,
  assets,
  portfolios,
}: {
  currency: string;
  assets: { id: string; symbol: string; name: string }[];
  portfolios: { id: string; name: string }[];
}) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [assetId, setAssetId] = useState("");
  const [portfolioId, setPortfolioId] = useState("");
  const [frequency, setFrequency] = useState("monthly");
  const [nextRunDate, setNextRunDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [reminderDays, setReminderDays] = useState("1");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dca-reminders");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal memuat pengingat DCA.");
        setReminders([]);
      } else {
        setError("");
        setReminders(data.reminders ?? []);
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat memuat pengingat DCA.");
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
      const res = await fetch("/api/dca-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          amount: Number(amount),
          assetId: assetId || null,
          portfolioId: portfolioId || null,
          frequency,
          intervalCount: 1,
          nextRunDate,
          reminderDays: Number(reminderDays) || 0,
          active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan pengingat DCA.");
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

  async function toggle(r: Reminder) {
    const res = await fetch("/api/dca-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle", id: r.id, active: !r.active }),
    });
    if (res.ok) load();
  }

  async function remove(r: Reminder) {
    if (!confirm(`Hapus pengingat DCA "${r.name}"?`)) return;
    const res = await fetch("/api/dca-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id: r.id }),
    });
    if (res.ok) load();
  }

  const inputCls =
    "h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base";

  return (
    <section className="rounded-card bg-surface p-4 shadow-card md:p-6 dark:border dark:border-line">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <CalendarClock className="size-5 text-accent" /> Setoran Rutin (DCA)
        </h2>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
        >
          {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
          {showForm ? "Tutup" : "Pengingat Baru"}
        </button>
      </div>
      <p className="mt-1 text-sm text-text-2">
        Pengingat untuk menyetor berkala; pembelian tetap kamu catat sendiri
        agar harga dan unitnya akurat.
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
            placeholder="Nama pengingat (mis. DCA Bitcoin)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
          <input
            required
            type="number"
            min={1}
            step="any"
            placeholder="Nominal setoran"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputCls} tabular`}
          />
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Aset (opsional)</span>
            <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className={inputCls}>
              <option value="">Tanpa aset tertentu</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>{a.symbol} — {a.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Portofolio (opsional)</span>
            <select value={portfolioId} onChange={(e) => setPortfolioId(e.target.value)} className={inputCls}>
              <option value="">Tanpa portofolio tertentu</option>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label text-text-2">Frekuensi</span>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className={inputCls}>
              {Object.entries(RECURRING_FREQUENCY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Setoran berikutnya</span>
              <input
                required
                type="date"
                value={nextRunDate}
                onChange={(e) => setNextRunDate(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Ingatkan (hari sebelum)</span>
              <input
                type="number"
                min={0}
                max={30}
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                className={`${inputCls} tabular`}
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink sm:col-span-2"
          >
            {saving ? "Menyimpan..." : "Simpan Pengingat DCA"}
          </button>
        </form>
      )}

      {loading ? (
        <div aria-label="Memuat pengingat DCA" className="mt-4 h-16 animate-pulse rounded-tile bg-surface-2" />
      ) : reminders.length === 0 ? (
        <p className="mt-4 text-sm text-text-2">Belum ada pengingat setoran rutin.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {reminders.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-tile bg-surface-2 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {r.name}
                  {r.assetSymbol ? ` (${r.assetSymbol})` : ""}
                  {!r.active && (
                    <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-text-2">
                      Nonaktif
                    </span>
                  )}
                </p>
                <p className="text-caption text-text-2">
                  {RECURRING_FREQUENCY_LABELS[r.frequency as keyof typeof RECURRING_FREQUENCY_LABELS] ?? r.frequency}
                  {r.portfolioName ? ` · ${r.portfolioName}` : ""} · berikutnya{" "}
                  {formatDateID(r.nextRunDate)} · diingatkan {r.reminderDays} hari sebelum
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Money value={r.amount} currency={currency} className="text-sm font-semibold" />
                <button
                  type="button"
                  onClick={() => toggle(r)}
                  className="h-9 rounded-full bg-surface px-3 text-xs font-semibold text-text-2"
                >
                  {r.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <button
                  type="button"
                  aria-label={`Hapus pengingat ${r.name}`}
                  onClick={() => remove(r)}
                  className="grid size-9 place-items-center rounded-full bg-surface text-negative"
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
