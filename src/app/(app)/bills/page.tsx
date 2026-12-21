"use client";

import { useEffect, useState, useCallback } from "react";
import { CheckCircle2, Plus, Receipt, Trash2 } from "lucide-react";
import { Money } from "@/components/money";
import { formatDateID } from "@/lib/format";
import { useApp } from "@/components/providers";

type Bill = {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  frequency: string;
  paidAt: string | null;
};

export default function BillsPage() {
  const { triggerRefresh } = useApp();
  const [bills, setBills] = useState<Bill[]>([]);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    const [bRes, wRes] = await Promise.all([
      fetch("/api/planning?kind=bills"),
      fetch("/api/wallets"),
    ]);
    if (bRes.ok) setBills((await bRes.json()).bills ?? []);
    if (wRes.ok) setWallets((await wRes.json()).wallets ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addBill(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !Number(amount)) return;
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_bill",
        name: name.trim(),
        amount: Number(amount),
        dueDate,
      }),
    });
    setName("");
    setAmount("");
    load();
  }

  async function payBill(bill: Bill) {
    const walletId = wallets[0]?.id;
    if (!walletId) return alert("Buat dompet terlebih dahulu");
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pay_bill", id: bill.id, walletId }),
    });
    triggerRefresh();
    load();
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
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">Tagihan Berulang</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Tandai lunas sekali ketuk dan otomatis tercatat sebagai pengeluaran
        </p>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Receipt className="size-5 text-accent" /> Daftar Tagihan
          </h2>
          {bills.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada tagihan (listrik, internet, kos, langganan).
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {bills.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="font-semibold">{b.name}</p>
                    <p className="text-caption text-text-2">
                      Jatuh tempo: {formatDateID(b.dueDate)}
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
                        onClick={() => payBill(b)}
                        className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
                      >
                        Tandai Lunas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteBill(b.id)}
                      className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                    >
                      <Trash2 className="size-3.5" />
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
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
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
  );
}
