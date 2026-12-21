"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2, Scale } from "lucide-react";
import { Money } from "@/components/money";
import { formatDateID } from "@/lib/format";

type Debt = {
  id: string;
  direction: "debt" | "receivable";
  counterparty: string;
  principal: number;
  paidAmount: number;
  dueDate: string | null;
  note: string | null;
  settledAt: string | null;
};

export default function DebtsPage() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [direction, setDirection] = useState<"debt" | "receivable">("debt");
  const [counterparty, setCounterparty] = useState("");
  const [principal, setPrincipal] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/planning?kind=debts");
    if (res.ok) setDebts((await res.json()).debts ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!counterparty.trim() || !Number(principal)) return;
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_debt",
        direction,
        counterparty: counterparty.trim(),
        principal: Number(principal),
        dueDate: dueDate || null,
        note: note.trim() || undefined,
      }),
    });
    setCounterparty("");
    setPrincipal("");
    setDueDate("");
    setNote("");
    load();
  }

  async function payDebt(d: Debt) {
    const rem = Math.max(0, d.principal - d.paidAmount);
    const val = prompt(`Nominal pembayaran untuk ${d.counterparty} (sisa Rp ${rem.toLocaleString("id-ID")}):`, String(rem));
    const num = Number(val);
    if (!num || num <= 0) return;
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pay_debt", id: d.id, amount: num }),
    });
    load();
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
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">Utang & Piutang</h1>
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

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line">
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
                    <div className="flex items-start justify-between gap-2">
                      <div>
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
                            onClick={() => payDebt(d)}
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
                          onClick={() => deleteDebt(d.id)}
                          className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                        >
                          <Trash2 className="size-3.5" />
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
                        Total: <Money value={d.principal} className="text-text" />
                      </span>
                    </div>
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
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <input
              placeholder="Catatan (opsional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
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
  );
}
