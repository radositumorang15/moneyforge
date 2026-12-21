"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, RefreshCw, Trash2, Landmark, Smartphone, Wallet, CreditCard } from "lucide-react";
import { Money } from "@/components/money";
import { useApp } from "@/components/providers";

type WalletRow = {
  id: string;
  type: "cash" | "bank" | "ewallet" | "credit_card" | "other";
  name: string;
  balance: number;
  includeInTotal: boolean;
  creditLimit: number | null;
  dueDay: number | null;
  cardLast4: string | null;
};

const TYPE_LABELS: Record<string, string> = {
  bank: "Rekening Bank",
  ewallet: "E-Wallet",
  cash: "Tunai",
  credit_card: "Kartu Kredit",
  other: "Lainnya",
};

export default function WalletsPage() {
  const { triggerRefresh } = useApp();
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletRow["type"]>("bank");
  const [openingBalance, setOpeningBalance] = useState("");
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/wallets");
    if (res.ok) {
      const data = await res.json();
      setWallets(data.wallets ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    await fetch("/api/wallets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        type,
        openingBalance: Number(openingBalance) || 0,
        includeInTotal,
      }),
    });
    setName("");
    setOpeningBalance("");
    setSaving(false);
    triggerRefresh();
    load();
  }

  async function reconcile(w: WalletRow) {
    const val = prompt(`Masukkan saldo aktual untuk ${w.name} (Rp):`, String(Math.round(w.balance)));
    if (val === null) return;
    const num = Number(val);
    if (Number.isNaN(num)) return;
    await fetch(`/api/wallets/${w.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reconcileBalance: num }),
    });
    triggerRefresh();
    load();
  }

  async function archiveWallet(id: string) {
    if (!confirm("Arsipkan dompet ini?")) return;
    await fetch(`/api/wallets/${id}`, { method: "DELETE" });
    triggerRefresh();
    load();
  }

  const total = wallets.filter((w) => w.includeInTotal).reduce((s, w) => s + w.balance, 0);

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <p className="text-caption text-white/80">Total Saldo Semua Dompet Aktif</p>
        <Money value={total} className="mt-1 block text-balance sm:text-5xl" />
        <p className="mt-1 text-sm text-white/80">
          {wallets.length} dompet terhubung · Saldo dihitung otomatis dari transaksi
        </p>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-8">
          <div className="grid gap-3 sm:grid-cols-2">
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
                  className="relative overflow-hidden rounded-card bg-gradient-to-br from-[#1C1C1F] via-[#0A0A0A] to-[#161618] p-5 text-white shadow-card"
                >
                  <div className="pointer-events-none absolute -right-8 -bottom-8 size-32 rounded-full bg-ember-500/20 blur-2xl" />
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-9 place-items-center rounded-full bg-white/10">
                        <Icon className="size-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">{w.name}</p>
                        <p className="text-[11px] text-white/60">
                          {TYPE_LABELS[w.type]} {!w.includeInTotal && "· Dikecualikan"}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => reconcile(w)}
                        title="Rekonsiliasi saldo"
                        className="grid size-8 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
                      >
                        <RefreshCw className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => archiveWallet(w.id)}
                        title="Arsipkan"
                        className="grid size-8 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-negative/80"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-5">
                    <Money value={w.balance} className="text-2xl" prefixClassName="text-white/55" />
                  </div>
                  <p className="mt-3 text-xs tabular tracking-widest text-white/50">
                    •••• {w.cardLast4 ?? "0000"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Tambah Dompet</h2>
          <form onSubmit={addWallet} className="space-y-3.5">
            <input
              required
              placeholder="Nama dompet (mis. GoPay, BCA, Tunai)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <select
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
              placeholder="Saldo awal (Rp)"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
            />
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
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" />
              {saving ? "Menyimpan..." : "Tambah Dompet"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
