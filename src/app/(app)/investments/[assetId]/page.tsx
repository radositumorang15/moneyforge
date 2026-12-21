"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import { Money } from "@/components/money";
import { useApp } from "@/components/providers";
import { formatDateID, formatPercentID } from "@/lib/format";

type Detail = {
  baseCurrency: string;
  asset: {
    id: string;
    type: string;
    symbol: string;
    name: string;
    currency: string;
    priceSource: string;
    lastPrice: number | null;
    lastFxRate: number;
    lastPriceAt: string | null;
  };
  positions: {
    portfolioId: string;
    portfolioName: string;
    units: number;
    avgCost: number;
    totalCost: number;
    marketValue: number;
    unrealizedPL: number;
    unrealizedPLPct: number;
    realizedPL: number;
    dividends: number;
    priceStale: boolean;
  }[];
  totals: {
    units: number;
    totalCost: number;
    marketValue: number;
    unrealizedPL: number;
    realizedPL: number;
    dividends: number;
  };
  transactions: {
    id: string;
    portfolioName: string;
    kind: string;
    quantity: number;
    price: number;
    fee: number;
    tax: number;
    fxRate: number;
    executedAt: string;
    note: string | null;
  }[];
  priceHistory: { date: string; closePrice: number; fxRate: number; source: string }[];
};

const TYPE_LABELS: Record<string, string> = {
  stock: "Saham",
  mutual_fund: "Reksa Dana",
  gold: "Emas",
  crypto: "Kripto",
  bond: "Obligasi / SBN",
  deposit: "Deposito",
  other: "Lainnya",
};

const KIND_LABELS: Record<string, string> = {
  buy: "Beli",
  sell: "Jual",
  dividend: "Dividen",
  split: "Split",
  fee: "Biaya",
};

export default function AssetDetailPage({
  params,
}: {
  params: Promise<{ assetId: string }>;
}) {
  const { privacyMode } = useApp();
  const { assetId } = use(params);
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newFx, setNewFx] = useState("");
  const [priceError, setPriceError] = useState("");
  const [savingPrice, setSavingPrice] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/investments/${assetId}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || "Gagal memuat detail aset.");
        setData(null);
        return;
      }
      setError("");
      setData(json);
      setNewPrice(json.asset.lastPrice != null ? String(json.asset.lastPrice) : "");
      setNewFx(
        json.asset.currency !== json.baseCurrency && json.asset.lastFxRate > 1
          ? String(json.asset.lastFxRate)
          : ""
      );
    } catch {
      setError("Terjadi kesalahan jaringan saat memuat detail aset.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  async function submitPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const price = Number(newPrice);
    if (!(price > 0)) {
      setPriceError("Harga harus lebih dari 0.");
      return;
    }
    const isForeign = data.asset.currency !== data.baseCurrency;
    if (isForeign && !(Number(newFx) > 0)) {
      setPriceError(`Kurs ${data.asset.currency} ke ${data.baseCurrency} wajib diisi.`);
      return;
    }
    setSavingPrice(true);
    setPriceError("");
    try {
      const res = await fetch("/api/investments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_price",
          assetId,
          price,
          fxRate: isForeign ? Number(newFx) : undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setPriceError(json?.error || "Gagal memperbarui harga.");
        return;
      }
      await load();
    } catch {
      setPriceError("Terjadi kesalahan jaringan.");
    } finally {
      setSavingPrice(false);
    }
  }

  const asset = data?.asset;
  const base = data?.baseCurrency ?? "IDR";
  const stale = data?.positions.some((p) => p.priceStale);

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <Link
          href="/investments"
          className="glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke Investasi
        </Link>
        {loading ? (
          <div className="mt-4 h-10 w-64 animate-pulse rounded-tile bg-white/20" aria-label="Memuat aset" />
        ) : asset ? (
          <>
            <h1 className="mt-4 text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              {asset.symbol} — {asset.name}
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              {TYPE_LABELS[asset.type] ?? asset.type} · {asset.currency} · sumber harga{" "}
              {asset.priceSource}
              {asset.lastPriceAt
                ? ` · diperbarui ${formatDateID(asset.lastPriceAt)}`
                : " · harga belum dicatat"}
              {stale ? " · harga usang" : ""}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="glass rounded-tile p-3.5">
                <p className="text-caption text-white/75">Harga Kini</p>
                {asset.lastPrice != null ? (
                  <Money value={asset.lastPrice} currency={asset.currency} className="mt-1 block text-lg" />
                ) : (
                  <p className="mt-1 text-lg font-semibold">—</p>
                )}
              </div>
              <div className="glass rounded-tile p-3.5">
                <p className="text-caption text-white/75">Total Unit</p>
                <p className="mt-1 text-lg font-semibold tabular">
                  {(data?.totals.units ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 6 })}
                </p>
              </div>
              <div className="glass rounded-tile p-3.5">
                <p className="text-caption text-white/75">Nilai Pasar ({base})</p>
                <Money value={data?.totals.marketValue ?? 0} currency={base} className="mt-1 block text-lg" />
              </div>
              <div className="glass rounded-tile p-3.5">
                <p className="text-caption text-white/75">Modal ({base})</p>
                <Money value={data?.totals.totalCost ?? 0} currency={base} className="mt-1 block text-lg" />
              </div>
            </div>
          </>
        ) : (
          <h1 className="mt-4 text-2xl font-semibold">Detail Aset</h1>
        )}
      </section>

      <div className="relative -mt-6 space-y-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none">
        {error && (
          <div className="rounded-tile bg-negative/10 p-6 text-center text-sm text-negative" role="alert">
            <p>{error}</p>
            <button type="button" onClick={load} className="mt-3 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink">
              Coba lagi
            </button>
          </div>
        )}

        {data && asset && (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
                <h2 className="mb-1 text-lg font-semibold">Grafik Harga</h2>
                <p className="mb-4 text-caption text-text-2">
                  Dari riwayat harga tercatat (manual, transaksi beli/jual, atau
                  otomatis). Perbarui harga berkala agar grafik terisi.
                </p>
                {data.priceHistory.length < 2 ? (
                  <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                    Riwayat harga baru {data.priceHistory.length} titik. Grafik
                    muncul setelah harga tercatat pada minimal dua tanggal.
                  </p>
                ) : (
                  <div className="h-64 w-full min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.priceHistory}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v: string) => formatDateID(v)}
                          minTickGap={40}
                        />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          width={72}
                          tickFormatter={(v: number) => (privacyMode ? "•••" : v.toLocaleString("id-ID"))}
                          domain={["auto", "auto"]}
                        />
                        <RechartsTooltip
                          formatter={(v: number) => [
                            privacyMode ? "••••••" : `${asset.currency} ${v.toLocaleString("id-ID")}`,
                            "Harga",
                          ]}
                          labelFormatter={(v) => formatDateID(String(v))}
                        />
                        <Line type="monotone" dataKey="closePrice" name="Harga" stroke="#E2541B" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <form onSubmit={submitPrice} className="mt-5 flex flex-wrap items-end gap-2">
                  <label className="block flex-1 min-w-40">
                    <span className="mb-1 block text-label text-text-2">
                      Perbarui harga ({asset.currency})
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm tabular"
                    />
                  </label>
                  {asset.currency !== base && (
                    <label className="block flex-1 min-w-40">
                      <span className="mb-1 block text-label text-text-2">
                        Kurs {asset.currency} ke {base}
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={newFx}
                        onChange={(e) => setNewFx(e.target.value)}
                        className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm tabular"
                      />
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={savingPrice}
                    className="flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
                  >
                    <RefreshCw className="size-4" />
                    {savingPrice ? "Menyimpan..." : "Simpan Harga"}
                  </button>
                </form>
                {priceError && (
                  <p className="mt-2 text-caption font-medium text-negative" role="alert">
                    {priceError}
                  </p>
                )}
              </section>

              <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-5 dark:md:border dark:md:border-line">
                <h2 className="mb-4 text-lg font-semibold">Posisi per Portofolio</h2>
                {data.positions.length === 0 ? (
                  <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                    Belum ada posisi aset ini. Catat transaksi beli di halaman Investasi.
                  </p>
                ) : (
                  <ul className="space-y-3 text-sm">
                    {data.positions.map((p) => (
                      <li key={p.portfolioId} className="rounded-tile bg-surface-2 p-4">
                        <p className="flex items-center justify-between font-semibold">
                          {p.portfolioName}
                          <Money value={p.marketValue} currency={base} />
                        </p>
                        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-caption text-text-2">
                          <div>Unit: <span className="tabular text-text">{p.units.toLocaleString("id-ID", { maximumFractionDigits: 6 })}</span></div>
                          <div>Harga rata-rata: <Money value={p.avgCost} currency={base} className="text-text" /></div>
                          <div>Modal: <Money value={p.totalCost} currency={base} className="text-text" /></div>
                          <div>
                            Untung/rugi:{" "}
                            <span className={p.unrealizedPL >= 0 ? "text-positive" : "text-negative"}>
                              <Money value={p.unrealizedPL} showPlus currency={base} /> (
                              {formatPercentID(p.unrealizedPLPct)})
                            </span>
                          </div>
                          <div>Terealisasi: <Money value={p.realizedPL} showPlus currency={base} className="text-text" /></div>
                          <div>Dividen: <Money value={p.dividends} currency={base} className="text-text" /></div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
              <h2 className="mb-3 text-lg font-semibold">Riwayat Transaksi Aset Ini</h2>
              {data.transactions.length === 0 ? (
                <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                  Belum ada transaksi untuk aset ini.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.transactions.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          <span className="uppercase text-accent">{KIND_LABELS[t.kind] ?? t.kind}</span>
                          {" · "}{t.portfolioName}
                        </p>
                        <p className="truncate text-caption text-text-2">
                          {formatDateID(t.executedAt)} ·{" "}
                          {t.kind === "split"
                            ? `rasio ${t.quantity.toLocaleString("id-ID")}`
                            : `${t.quantity.toLocaleString("id-ID", { maximumFractionDigits: 6 })} unit @ ${asset.currency} ${t.price.toLocaleString("id-ID")}`}
                          {t.fee > 0 && <> · biaya <Money value={t.fee} currency={base} className="font-normal" /></>}
                          {t.tax > 0 && <> · pajak <Money value={t.tax} currency={base} className="font-normal" /></>}
                          {t.note ? ` · ${t.note}` : ""}
                        </p>
                      </div>
                      {t.kind !== "split" && (
                        <Money
                          value={t.quantity * t.price * (t.fxRate || 1)}
                          currency={base}
                          className="shrink-0"
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
