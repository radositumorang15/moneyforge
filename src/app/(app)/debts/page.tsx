"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2, Scale, X } from "lucide-react";
import { Money } from "@/components/money";
import { formatDateID } from "@/lib/format";
import { DateField } from "@/components/date-field";
import { useApp } from "@/components/providers";

type Debt = {
  id: string;
  direction: "debt" | "receivable";
  counterparty: string;
  principal: number;
  paidAmount: number;
  remaining?: number;
  dueDate: string | null;
  note: string | null;
  settledAt: string | null;
  installmentCount?: number | null;
  installmentInterval?: string;
  installmentAmount?: number | null;
  interestRate?: number;
  firstDueDate?: string | null;
  schedule?: {
    totalPayment: number;
    rows: {
      index: number;
      dueDate: string | null;
      payment: number;
      principalPart: number;
      interestPart: number;
      remainingPrincipal: number;
      covered: boolean;
    }[];
  } | null;
  payments?: {
    id: string;
    amount: number;
    walletName: string | null;
    paidAt: string;
    note: string | null;
  }[];
};

const INTERVAL_LABELS: Record<string, string> = {
  weekly: "per minggu",
  biweekly: "per 2 minggu",
  monthly: "per bulan",
};

export default function DebtsPage() {
  const { t } = useApp();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [pageError, setPageError] = useState("");
  const [direction, setDirection] = useState<"debt" | "receivable">("debt");
  const [counterparty, setCounterparty] = useState("");
  const [principal, setPrincipal] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [payTarget, setPayTarget] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payWalletId, setPayWalletId] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payError, setPayError] = useState("");
  const [paying, setPaying] = useState(false);
  // Cicilan
  const [tenor, setTenor] = useState("");
  const [interval, setIntervalValue] = useState("monthly");
  const [installmentAmount, setInstallmentAmount] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [firstDueDate, setFirstDueDate] = useState("");

  const load = useCallback(async () => {
    const [res, wRes] = await Promise.all([
      fetch("/api/planning?kind=debts"),
      fetch("/api/wallets"),
    ]);
    if (res.ok) setDebts((await res.json()).debts ?? []);
    if (wRes.ok) setWallets((await wRes.json()).wallets ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!counterparty.trim() || !Number(principal)) return;
    setPageError("");
    const res = await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_debt",
        direction,
        counterparty: counterparty.trim(),
        principal: Number(principal),
        dueDate: dueDate || null,
        note: note.trim() || undefined,
        installmentCount: tenor ? Number(tenor) : null,
        installmentInterval: interval,
        installmentAmount: installmentAmount ? Number(installmentAmount) : null,
        interestRate: interestRate ? Number(interestRate) : 0,
        firstDueDate: firstDueDate || null,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal menyimpan catatan utang/piutang.");
      return;
    }
    setCounterparty("");
    setPrincipal("");
    setDueDate("");
    setNote("");
    setTenor("");
    setInstallmentAmount("");
    setInterestRate("");
    setFirstDueDate("");
    load();
  }

  function openPay(d: Debt) {
    setPayTarget(d);
    setPayAmount(String(Math.round(Math.max(0, d.principal - d.paidAmount))));
    setPayWalletId(wallets[0]?.id ?? "");
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayError("");
  }

  async function payDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const num = Number(payAmount);
    if (!num || num <= 0) return;
    if (!payWalletId) {
      setPayError("Pilih dompet terlebih dahulu.");
      return;
    }
    setPaying(true);
    setPayError("");
    try {
      const res = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pay_debt",
          id: payTarget.id,
          amount: num,
          walletId: payWalletId,
          paidDate: payDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPayError(data.error || "Gagal mencatat pembayaran.");
        return;
      }
      setPayTarget(null);
      load();
    } catch {
      setPayError("Terjadi kesalahan jaringan.");
    } finally {
      setPaying(false);
    }
  }

  async function deleteDebt(id: string) {
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_debt", id }),
    });
    load();
  }

  const totalDebt = debts
    .filter((d) => d.direction === "debt" && !d.settledAt)
    .reduce((s, d) => s + Math.max(0, d.principal - d.paidAmount), 0);
  const totalReceivable = debts
    .filter((d) => d.direction === "receivable" && !d.settledAt)
    .reduce((s, d) => s + Math.max(0, d.principal - d.paidAmount), 0);

  return (
    <>
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">{t("debtsTitle")}</h1>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-lg">
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Sisa Utang</p>
            <Money value={totalDebt} className="mt-1 block text-xl" />
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Sisa Piutang</p>
            <Money value={totalReceivable} className="mt-1 block text-xl" />
          </div>
        </div>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line dark:md:shadow-none">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Scale className="size-5 text-accent" /> Daftar Catatan
          </h2>
          {debts.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada catatan utang atau piutang.
            </p>
          ) : (
            <div className="space-y-3">
              {debts.map((d) => {
                const pct = Math.min(100, (d.paidAmount / d.principal) * 100);
                return (
                  <div key={d.id} className="rounded-tile bg-surface-2 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            d.direction === "debt"
                              ? "bg-negative/10 text-negative"
                              : "bg-positive/10 text-positive"
                          }`}
                        >
                          {d.direction === "debt" ? "Utang" : "Piutang"}
                        </span>
                        <p className="mt-1 font-semibold">{d.counterparty}</p>
                        {d.dueDate && (
                          <p className="text-caption text-text-2">
                            Tenggat: {formatDateID(d.dueDate)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!d.settledAt ? (
                          <button
                            type="button"
                            onClick={() => openPay(d)}
                            className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
                          >
                            Catat Bayar
                          </button>
                        ) : (
                          <span className="rounded-full bg-positive/10 px-3 py-1 text-xs font-semibold text-positive">
                            Lunas
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`Hapus catatan ${d.counterparty}`}
                          onClick={() => deleteDebt(d.id)}
                          className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative sm:size-8"
                        >
                          <Trash2 className="size-4 sm:size-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1.5 flex justify-between text-caption text-text-2">
                      <span>
                        Dibayar: <Money value={d.paidAmount} className="text-text" />
                      </span>
                      <span>
                        Sisa: <Money value={Math.max(0, d.principal - d.paidAmount)} className="text-text" />
                        {" · "}Total: <Money value={d.principal} className="text-text" />
                      </span>
                    </div>
                    {d.installmentCount ? (
                      <p className="mt-1.5 text-caption text-text-2">
                        Cicilan {d.installmentCount}x{" "}
                        <Money value={d.installmentAmount ?? 0} className="text-text" />{" "}
                        {INTERVAL_LABELS[d.installmentInterval ?? "monthly"]}
                        {d.interestRate ? ` · bunga ${String(d.interestRate).replace(".", ",")}%/tahun` : " · tanpa bunga"}
                        {d.schedule ? (
                          <> · total bayar <Money value={d.schedule.totalPayment} className="text-text" /></>
                        ) : null}
                      </p>
                    ) : null}
                    {d.schedule && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-caption font-semibold text-text-2">
                          Jadwal angsuran
                        </summary>
                        <div className="mt-1.5 max-w-full overflow-x-auto">
                          <table className="w-full text-caption text-text-2">
                            <thead>
                              <tr className="text-left">
                                <th className="py-1 pr-2 font-medium">Ke</th>
                                <th className="py-1 pr-2 font-medium">Jatuh tempo</th>
                                <th className="py-1 pr-2 font-medium">Angsuran</th>
                                <th className="py-1 pr-2 font-medium">Pokok</th>
                                <th className="py-1 pr-2 font-medium">Bunga</th>
                                <th className="py-1 font-medium">Sisa pokok</th>
                              </tr>
                            </thead>
                            <tbody>
                              {d.schedule.rows.map((r) => (
                                <tr key={r.index} className={r.covered ? "text-positive" : ""}>
                                  <td className="py-1 pr-2">{r.index}{r.covered ? " ✓" : ""}</td>
                                  <td className="py-1 pr-2">{r.dueDate ? formatDateID(r.dueDate) : "-"}</td>
                                  <td className="py-1 pr-2"><Money value={r.payment} /></td>
                                  <td className="py-1 pr-2"><Money value={r.principalPart} /></td>
                                  <td className="py-1 pr-2"><Money value={r.interestPart} /></td>
                                  <td className="py-1"><Money value={r.remainingPrincipal} /></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    )}
                    {(d.payments ?? []).length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-caption font-semibold text-text-2">
                          Riwayat pembayaran ({d.payments!.length})
                        </summary>
                        <ul className="mt-1.5 space-y-1 text-caption text-text-2">
                          {d.payments!.map((pay) => (
                            <li key={pay.id} className="flex justify-between gap-2">
                              <span>
                                {formatDateID(pay.paidAt)}
                                {pay.walletName ? ` · ${pay.walletName}` : ""}
                                {pay.note ? ` · ${pay.note}` : ""}
                              </span>
                              <Money value={pay.amount} className="text-text" />
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Catat Utang / Piutang</h2>
          <form onSubmit={addDebt} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              {(["debt", "receivable"] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={`h-10 rounded-full text-xs font-semibold ${
                    direction === dir
                      ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                      : "bg-surface-2 text-text-2"
                  }`}
                >
                  {dir === "debt" ? "Saya Berutang" : "Orang Berutang"}
                </button>
              ))}
            </div>
            <input
              required
              placeholder="Nama pihak / orang"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <input
              type="number"
              required
              placeholder="Nominal pokok (Rp)"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
            />
            <DateField
              value={dueDate}
              onChange={setDueDate}
              ariaLabel="Tanggal jatuh tempo utang"
              allowClear
              className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <input
              placeholder="Catatan (opsional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <fieldset className="space-y-3.5 rounded-tile border border-line p-3.5">
              <legend className="px-1 text-label text-text-2">Cicilan (opsional)</legend>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Tenor (kali)</span>
                  <input type="number" min="1" max="600" placeholder="mis. 12" value={tenor} onChange={(e) => setTenor(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Interval</span>
                  <select value={interval} onChange={(e) => setIntervalValue(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                    <option value="weekly">Mingguan</option>
                    <option value="biweekly">2 Mingguan</option>
                    <option value="monthly">Bulanan</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Angsuran/periode (Rp)</span>
                  <input type="number" min="1" placeholder="Kosong = dihitung" value={installmentAmount} onChange={(e) => setInstallmentAmount(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-label text-text-2">Bunga (%/tahun)</span>
                  <input type="number" min="0" max="100" step="0.01" placeholder="0" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular" />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-label text-text-2">Jatuh tempo angsuran pertama</span>
                <DateField value={firstDueDate} onChange={setFirstDueDate} ariaLabel="Jatuh tempo angsuran pertama" allowClear className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base" />
              </label>
            </fieldset>
            {pageError && (
              <p className="rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">{pageError}</p>
            )}
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" /> Simpan Catatan
            </button>
          </form>
        </section>
      </div>
    </div>
      {payTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Catat pembayaran">
          <form onSubmit={payDebt} className="w-full max-w-sm space-y-4 rounded-card bg-surface p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Catat Pembayaran</h2>
                <p className="text-sm text-text-2">
                  {payTarget.counterparty} · sisa{" "}
                  <Money value={Math.max(0, payTarget.principal - payTarget.paidAmount)} />
                </p>
              </div>
              <button type="button" aria-label="Tutup" onClick={() => setPayTarget(null)} className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface-2">
                <X className="size-4" />
              </button>
            </div>
            <input
              type="number"
              min="1"
              required
              autoFocus
              placeholder="Nominal pembayaran (Rp)"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
            />
            <label className="block">
              <span className="mb-1 block text-label text-text-2">
                {payTarget.direction === "debt" ? "Dompet sumber (saldo berkurang)" : "Dompet tujuan (saldo bertambah)"}
              </span>
              <select value={payWalletId} onChange={(e) => setPayWalletId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Pilih dompet</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Tanggal bayar</span>
              <DateField value={payDate} onChange={setPayDate} ariaLabel="Tanggal pembayaran" className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base" />
            </label>
            {payError && <p className="text-caption font-medium text-negative" role="alert">{payError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="h-11 flex-1 rounded-full bg-surface-2 text-sm font-semibold">
                Batal
              </button>
              <button type="submit" disabled={paying} className="h-11 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink">
                {paying ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
