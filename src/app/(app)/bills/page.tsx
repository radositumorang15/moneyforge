"use client";

import { useEffect, useState, useCallback } from "react";
import { CheckCircle2, Plus, Receipt, Trash2, AlertTriangle, X } from "lucide-react";
import { Money } from "@/components/money";
import { formatDateID } from "@/lib/format";
import { useApp } from "@/components/providers";
import { DateField } from "@/components/date-field";

type Bill = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  frequency: string;
  paidAt: string | null;
  walletId?: string | null;
  categoryId?: string | null;
  walletName?: string | null;
  categoryName?: string | null;
  reminderDays?: number | null;
  overdue?: boolean;
  overdueDays?: number;
};

const FREQUENCY_LABELS: Record<string, string> = {
  once: "Sekali",
  weekly: "Mingguan",
  biweekly: "2 Mingguan",
  monthly: "Bulanan",
  quarterly: "3 Bulanan",
  semiannual: "6 Bulanan",
  yearly: "Tahunan",
};

export default function BillsPage() {
  const { triggerRefresh, t } = useApp();
  const [bills, setBills] = useState<Bill[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [frequency, setFrequency] = useState<string>("monthly");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [reminderDays, setReminderDays] = useState("3");
  const [pageError, setPageError] = useState("");
  const [payTarget, setPayTarget] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payWalletId, setPayWalletId] = useState("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  const load = useCallback(async () => {
    const [bRes, wRes, cRes] = await Promise.all([
      fetch("/api/planning?kind=bills"),
      fetch("/api/wallets"),
      fetch("/api/categories"),
    ]);
    if (bRes.ok) setBills((await bRes.json()).bills ?? []);
    if (wRes.ok) setWallets((await wRes.json()).wallets ?? []);
    if (cRes.ok) {
      const cats = (await cRes.json()).categories ?? [];
      setCategories(cats.filter((c: { type: string }) => c.type === "expense"));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addBill(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !Number(amount)) return;
    setPageError("");
    const res = await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_bill",
        name: name.trim(),
        amount: Number(amount),
        dueDate,
        frequency,
        walletId: walletId || null,
        categoryId: categoryId || null,
        reminderDays: reminderDays === "" ? null : Number(reminderDays),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal menyimpan tagihan.");
      return;
    }
    setName("");
    setAmount("");
    load();
  }

  function openPay(bill: Bill) {
    setPayTarget(bill);
    setPayAmount(String(Math.round(bill.amount)));
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayWalletId(bill.walletId || wallets[0]?.id || "");
    setPayError("");
  }

  async function payBill(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    if (!payWalletId) {
      setPayError("Pilih dompet pembayaran terlebih dahulu.");
      return;
    }
    const num = Number(payAmount);
    if (!num || num <= 0) {
      setPayError("Nominal pembayaran harus lebih dari 0.");
      return;
    }
    setPaying(true);
    setPayError("");
    try {
      const res = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pay_bill",
          id: payTarget.id,
          walletId: payWalletId,
          amount: num,
          paidDate: payDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPayError(data.error || "Gagal mencatat pelunasan.");
        return;
      }
      setPayTarget(null);
      triggerRefresh();
      load();
    } catch {
      setPayError("Terjadi kesalahan jaringan.");
    } finally {
      setPaying(false);
    }
  }

  async function deleteBill(id: string) {
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_bill", id }),
    });
    load();
  }

  return (
    <>
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">{t("billsTitle")}</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Tandai lunas dan otomatis tercatat sebagai pengeluaran; tagihan berulang dibuatkan periode berikutnya
        </p>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line dark:md:shadow-none">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Receipt className="size-5 text-accent" /> Daftar Tagihan
          </h2>
          {pageError && (
            <p className="rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
              {pageError}
            </p>
          )}
          {bills.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada tagihan (listrik, internet, kos, langganan).
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {bills.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {b.name}
                      {b.overdue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-negative/10 px-2.5 py-0.5 text-[11px] font-semibold text-negative">
                          <AlertTriangle className="size-3" /> Terlambat {b.overdueDays} hari
                        </span>
                      )}
                    </p>
                    <p className="text-caption text-text-2">
                      Jatuh tempo: {formatDateID(b.dueDate)} ·{" "}
                      {FREQUENCY_LABELS[b.frequency] ?? b.frequency}
                      {b.walletName ? ` · ${b.walletName}` : ""}
                      {b.categoryName ? ` · ${b.categoryName}` : ""}
                      {b.reminderDays != null
                        ? ` · Pengingat ${b.reminderDays} hari sebelumnya`
                        : ""}
                      {b.paidAt ? ` · Lunas ${formatDateID(b.paidAt)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Money value={b.amount} />
                    {b.paidAt ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-positive/10 px-3 py-1 text-caption font-semibold text-positive">
                        <CheckCircle2 className="size-3.5" /> Lunas
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openPay(b)}
                        className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
                      >
                        Tandai Lunas
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Hapus tagihan ${b.name}`}
                      onClick={() => deleteBill(b.id)}
                      className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative sm:size-8"
                    >
                      <Trash2 className="size-4 sm:size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Tambah Tagihan</h2>
          <form onSubmit={addBill} className="space-y-3.5">
            <input
              required
              placeholder="Nama tagihan (mis. WiFi, Listrik PLN)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <input
              type="number"
              required
              placeholder="Nominal (Rp)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
            />
            <label className="block">
              <span className="mb-1 block text-label text-text-2">
                Tanggal jatuh tempo{dueDate ? ` — ${formatDateID(dueDate)}` : ""}
              </span>
              <DateField
                value={dueDate}
                onChange={setDueDate}
                ariaLabel="Tanggal jatuh tempo"
                className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Interval pengulangan</span>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
              >
                {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Dompet pembayaran</span>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
              >
                <option value="">Dompet pertama (bawaan)</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Kategori pengeluaran</span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
              >
                <option value="">Tanpa kategori khusus</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">
                Pengingat (hari sebelum jatuh tempo)
              </span>
              <input
                type="number"
                min={0}
                max={30}
                placeholder="mis. 3"
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
              />
            </label>
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" /> Simpan Tagihan
            </button>
          </form>
        </section>
      </div>
    </div>

      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => setPayTarget(null)}>
          <form onSubmit={payBill} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Bayar tagihan ${payTarget.name}`} className="w-full max-w-md space-y-4 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Bayar Tagihan</h3>
              <button type="button" aria-label="Tutup" onClick={() => setPayTarget(null)} className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text">
                <X className="size-4" />
              </button>
            </div>
            <p className="text-sm text-text-2">
              {payTarget.name} · jatuh tempo {formatDateID(payTarget.dueDate)} · nominal tagihan{" "}
              <Money value={payTarget.amount} className="text-text" />
              {payTarget.frequency !== "once" ? ". Setelah lunas, tagihan periode berikutnya otomatis dibuat." : ""}
            </p>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Nominal dibayar (Rp)</span>
              <input type="number" min="1" required autoFocus value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular focus:border-accent focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Tanggal bayar{payDate ? ` — ${formatDateID(payDate)}` : ""}</span>
              <DateField value={payDate} onChange={setPayDate} ariaLabel="Tanggal bayar tagihan" className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base" />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Dompet pembayaran</span>
              <select value={payWalletId} onChange={(e) => setPayWalletId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Pilih dompet</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
            {payError && <p className="text-caption font-medium text-negative" role="alert">{payError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2">Batal</button>
              <button type="submit" disabled={paying} className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink">
                {paying ? "Menyimpan..." : "Catat Lunas"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
