"use client";

import { useEffect, useState, useCallback } from "react";
import {
  TrendingUp,
  Plus,
  RefreshCw,
  Info,
  Trash2,
  Briefcase,
  X,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from "recharts";
import { Money } from "@/components/money";
import { DateField } from "@/components/date-field";
import { CATEGORY_PALETTE, formatPercentID, formatDateID } from "@/lib/format";

const ASSET_TYPE_LABELS: Record<string, string> = {
  stock: "Saham",
  mutual_fund: "Reksa Dana",
  gold: "Emas",
  crypto: "Kripto",
  bond: "Obligasi / SBN",
  deposit: "Deposito",
  other: "Lainnya",
};

type Position = {
  assetId: string;
  portfolioId: string;
  portfolioName: string;
  type: string;
  symbol: string;
  name: string;
  currency: string;
  units: number;
  avgCost: number;
  totalCost: number;
  lastPrice: number;
  lastPriceAt: string | null;
  marketValue: number;
  unrealizedPL: number;
  unrealizedPLPct: number;
  realizedPL: number;
  dividends: number;
};

type InvData = {
  portfolios: { id: string; name: string; broker: string | null }[];
  assets: { id: string; type: string; symbol: string; name: string; lastPrice: number | null }[];
  positions: Position[];
  transactions: {
    id: string;
    kind: string;
    assetSymbol: string;
    assetName: string;
    portfolioName: string;
    quantity: number;
    price: number;
    fee: number;
    executedAt: string;
  }[];
  summary: {
    totalCost: number;
    totalMarketValue: number;
    totalUnrealizedPL: number;
    totalUnrealizedPLPct: number;
    totalRealizedPL: number;
    totalDividends: number;
  };
};

export default function InvestmentsPage() {
  const [data, setData] = useState<InvData | null>(null);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [modal, setModal] = useState<"none" | "asset" | "txn" | "portfolio" | "price">("none");

  // Asset form
  const [aType, setAType] = useState("stock");
  const [aSymbol, setASymbol] = useState("");
  const [aName, setAName] = useState("");
  const [aPrice, setAPrice] = useState("");

  // Portfolio form
  const [pName, setPName] = useState("");
  const [pBroker, setPBroker] = useState("");

  // Txn form
  const [tPortfolioId, setTPortfolioId] = useState("");
  const [tAssetId, setTAssetId] = useState("");
  const [tKind, setTKind] = useState<"buy" | "sell" | "dividend">("buy");
  const [tQty, setTQty] = useState("");
  const [tPrice, setTPrice] = useState("");
  const [tFee, setTFee] = useState("0");
  const [tWalletId, setTWalletId] = useState("");
  const [tDate, setTDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Dialog perbarui harga (pengganti prompt)
  const [priceAsset, setPriceAsset] = useState<{ id: string; symbol: string; current: number } | null>(null);
  const [newPrice, setNewPrice] = useState("");

  const load = useCallback(async () => {
    const [invRes, wRes] = await Promise.all([
      fetch("/api/investments"),
      fetch("/api/wallets"),
    ]);
    if (invRes.ok) {
      const json: InvData = await invRes.json();
      setData(json);
      if (json.portfolios[0] && !tPortfolioId) setTPortfolioId(json.portfolios[0].id);
      if (json.assets[0] && !tAssetId) setTAssetId(json.assets[0].id);
    }
    if (wRes.ok) {
      const wj = await wRes.json();
      setWallets(wj.wallets ?? []);
    }
  }, [tPortfolioId, tAssetId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createPortfolio(e: React.FormEvent) {
    e.preventDefault();
    if (!pName.trim()) return;
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_portfolio", name: pName, broker: pBroker }),
    });
    setPName("");
    setPBroker("");
    setModal("none");
    load();
  }

  async function createAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!aSymbol.trim() || !aName.trim()) return;
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_asset",
        type: aType,
        symbol: aSymbol.trim().toUpperCase(),
        name: aName.trim(),
        lastPrice: aPrice ? Number(aPrice) : undefined,
      }),
    });
    setASymbol("");
    setAName("");
    setAPrice("");
    setModal("none");
    load();
  }

  async function recordTxn(e: React.FormEvent) {
    e.preventDefault();
    if (!tPortfolioId || !tAssetId) return;
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "record_transaction",
        portfolioId: tPortfolioId,
        assetId: tAssetId,
        kind: tKind,
        quantity: Number(tQty) || 0,
        price: Number(tPrice) || 0,
        fee: Number(tFee) || 0,
        sourceWalletId: tWalletId || null,
        executedAt: tDate ? new Date(`${tDate}T12:00:00`).toISOString() : undefined,
      }),
    });
    setTQty("");
    setTPrice("");
    setTFee("0");
    setModal("none");
    load();
  }

  function openUpdatePrice(assetId: string, symbol: string, current: number) {
    setPriceAsset({ id: assetId, symbol, current });
    setNewPrice(String(current || ""));
    setModal("price");
  }

  async function submitUpdatePrice(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(newPrice);
    if (!priceAsset || !num || num <= 0) return;
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_price", assetId: priceAsset.id, price: num }),
    });
    setPriceAsset(null);
    setModal("none");
    load();
  }

  async function deleteInvTxn(id: string) {
    if (!confirm("Hapus transaksi investasi ini?")) return;
    await fetch("/api/investments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_transaction", id }),
    });
    load();
  }

  // Allocation by asset type
  const allocMap = new Map<string, number>();
  for (const p of data?.positions ?? []) {
    if (p.marketValue > 0) {
      allocMap.set(p.type, (allocMap.get(p.type) ?? 0) + p.marketValue);
    }
  }
  const allocation = Array.from(allocMap.entries()).map(([type, value], idx) => ({
    name: ASSET_TYPE_LABELS[type] ?? type,
    value,
    color: CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
  }));

  const sum = data?.summary;

  return (
    <div className="space-y-0 md:space-y-6">
      {/* Hero */}
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-caption font-medium text-white/80">
              Nilai Portofolio Investasi
            </p>
            <div className="mt-1">
              <Money
                value={sum?.totalMarketValue ?? 0}
                className="text-balance sm:text-5xl"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="glass inline-flex h-7 items-center gap-1 rounded-full px-3 text-caption font-medium">
                {(sum?.totalUnrealizedPL ?? 0) >= 0 ? "↗" : "↘"}{" "}
                {formatPercentID(sum?.totalUnrealizedPLPct ?? 0)} dari modal
              </span>
              <span className="text-caption text-white/80">
                Modal: <Money value={sum?.totalCost ?? 0} className="text-white" />
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setModal("portfolio")}
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white"
            >
              <Briefcase className="size-3.5" />
              + Portofolio
            </button>
            <button
              type="button"
              onClick={() => setModal("asset")}
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white"
            >
              <Plus className="size-3.5" />
              + Aset
            </button>
            <button
              type="button"
              onClick={() => setModal("txn")}
              className="flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-ink shadow-xs"
            >
              <TrendingUp className="size-3.5" />
              Catat Beli/Jual
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5 sm:max-w-xl">
          <div className="glass rounded-tile p-3">
            <p className="text-[11px] text-white/75">Untung/Rugi Belum Terealisasi</p>
            <Money value={sum?.totalUnrealizedPL ?? 0} showPlus className="mt-1 block text-sm sm:text-base" />
          </div>
          <div className="glass rounded-tile p-3">
            <p className="text-[11px] text-white/75">Untung/Rugi Terealisasi</p>
            <Money value={sum?.totalRealizedPL ?? 0} showPlus className="mt-1 block text-sm sm:text-base" />
          </div>
          <div className="glass rounded-tile p-3">
            <p className="text-[11px] text-white/75">Dividen / Kupon</p>
            <Money value={sum?.totalDividends ?? 0} className="mt-1 block text-sm sm:text-base" />
          </div>
        </div>
      </section>

      {/* Main Sheet */}
      <div className="relative -mt-6 space-y-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none">
        {/* Disclaimer per PRD Section 7 */}
        <div className="flex items-center gap-2.5 rounded-tile bg-surface-2 px-4 py-3 text-caption text-text-2 md:bg-surface md:shadow-xs dark:border dark:border-line">
          <Info className="size-4 shrink-0 text-accent" />
          Data portofolio bersifat informasi pencatatan pribadi (metode harga rata-rata) dan bukan merupakan saran investasi.
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Holdings Table */}
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line">
            <h2 className="mb-4 text-lg font-semibold">Kepemilikan Aset</h2>
            {!data || data.positions.length === 0 ? (
              <div className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
                Belum ada kepemilikan aset. Tambahkan aset (mis. BBCA, RDPT, Emas, BTC) lalu catat transaksi beli.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-caption text-text-2">
                      <th className="pb-2.5 font-medium">Aset</th>
                      <th className="pb-2.5 font-medium text-right">Unit</th>
                      <th className="pb-2.5 font-medium text-right">Harga Rata-rata</th>
                      <th className="pb-2.5 font-medium text-right">Harga Kini</th>
                      <th className="pb-2.5 font-medium text-right">Nilai Pasar</th>
                      <th className="pb-2.5 font-medium text-right">Untung/Rugi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.positions.map((p) => (
                      <tr key={`${p.portfolioId}-${p.assetId}`} className="hover:bg-surface-2/60">
                        <td className="py-3">
                          <p className="font-semibold">{p.symbol}</p>
                          <p className="text-caption text-text-2">
                            {p.name} · {ASSET_TYPE_LABELS[p.type] ?? p.type}
                          </p>
                        </td>
                        <td className="py-3 text-right tabular">
                          {p.units.toLocaleString("id-ID", { maximumFractionDigits: 4 })}
                        </td>
                        <td className="py-3 text-right">
                          <Money value={p.avgCost} className="font-normal" />
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openUpdatePrice(p.assetId, p.symbol, p.lastPrice)}
                            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium hover:bg-ember-100 hover:text-ember-700"
                            title="Klik untuk memperbarui harga manual"
                          >
                            <Money value={p.lastPrice} className="text-xs" />
                            <RefreshCw className="size-3" />
                          </button>
                        </td>
                        <td className="py-3 text-right">
                          <Money value={p.marketValue} />
                        </td>
                        <td className="py-3 text-right">
                          <span
                            className={`inline-block font-semibold ${
                              p.unrealizedPL >= 0 ? "text-positive" : "text-negative"
                            }`}
                          >
                            <Money value={p.unrealizedPL} showPlus />
                            <span className="block text-caption">
                              {p.unrealizedPL >= 0 ? "↗" : "↘"} {formatPercentID(p.unrealizedPLPct)}
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Allocation Donut */}
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-lg font-semibold">Alokasi Aset</h2>
            {allocation.length === 0 ? (
              <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                Grafik alokasi muncul setelah kamu mencatat pembelian aset.
              </p>
            ) : (
              <>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={allocation}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={55}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {allocation.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-3 space-y-2 text-sm">
                  {allocation.map((a) => (
                    <li key={a.name} className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: a.color }}
                        />
                        {a.name}
                      </span>
                      <Money value={a.value} className="text-xs" />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        {/* Recent Investment Transactions */}
        {data && data.transactions.length > 0 && (
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-lg font-semibold">Riwayat Transaksi Investasi</h2>
            <ul className="divide-y divide-line">
              {data.transactions.map((t) => (
                <li key={t.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-semibold">
                      <span className="uppercase text-accent">{t.kind === "buy" ? "Beli" : t.kind === "sell" ? "Jual" : t.kind === "dividend" ? "Dividen" : t.kind}</span> · {t.assetSymbol} ({t.assetName})
                    </p>
                    <p className="text-caption text-text-2">
                      {formatDateID(t.executedAt)} · {t.portfolioName} · {t.quantity} unit @{" "}
                      <Money value={t.price} className="font-normal" />
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Money value={t.quantity * t.price} />
                    <button
                      type="button"
                      aria-label={`Hapus transaksi investasi ${t.assetSymbol}`}
                      onClick={() => deleteInvTxn(t.id)}
                      className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Modals */}
      {modal !== "none" && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={() => setModal("none")}
        >
          <div
            className="w-full max-w-md rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
          >
            {modal === "portfolio" && (
              <form onSubmit={createPortfolio} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Tambah Portofolio</h3>
                  <button
                    type="button"
                    aria-label="Tutup"
                    onClick={() => setModal("none")}
                    className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <input
                  required
                  placeholder="Nama portofolio (mis. Saham IDX)"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                <input
                  placeholder="Sekuritas / Platform (mis. Stockbit, Bibit)"
                  value={pBroker}
                  onChange={(e) => setPBroker(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
<div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModal("none")}
                    className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
                  >
                    Simpan Portofolio
                  </button>
                </div>
              </form>
            )}

            {modal === "asset" && (
              <form onSubmit={createAsset} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Tambah Aset Baru</h3>
                  <button
                    type="button"
                    aria-label="Tutup"
                    onClick={() => setModal("none")}
                    className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <select
                  value={aType}
                  onChange={(e) => setAType(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
                >
                  {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Kode aset (mis. BBCA, ANTM, BTC, SBN)"
                  value={aSymbol}
                  onChange={(e) => setASymbol(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base uppercase"
                />
                <input
                  required
                  placeholder="Nama Aset (mis. Bank Central Asia Tbk)"
                  value={aName}
                  onChange={(e) => setAName(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                <input
                  type="number"
                  placeholder="Harga terkini (Rp, opsional)"
                  value={aPrice}
                  onChange={(e) => setAPrice(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
<div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModal("none")}
                    className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
                  >
                    Simpan Aset
                  </button>
                </div>
              </form>
            )}

            {modal === "txn" && (
              <form onSubmit={recordTxn} className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Catat Transaksi Investasi</h3>
                  <button
                    type="button"
                    aria-label="Tutup"
                    onClick={() => setModal("none")}
                    className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["buy", "sell", "dividend"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTKind(k)}
                      className={`h-10 rounded-full text-xs font-semibold uppercase ${
                        tKind === k
                          ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                          : "bg-surface-2 text-text-2"
                      }`}
                    >
                      {k === "buy" ? "Beli" : k === "sell" ? "Jual" : "Dividen"}
                    </button>
                  ))}
                </div>

                <select
                  value={tPortfolioId}
                  onChange={(e) => setTPortfolioId(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                >
                  {data?.portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={tAssetId}
                  onChange={(e) => setTAssetId(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                >
                  {data?.assets.length === 0 && (
                    <option value="">Tambahkan aset terlebih dahulu</option>
                  )}
                  {data?.assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.symbol} — {a.name}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="Jumlah unit"
                    value={tQty}
                    onChange={(e) => setTQty(e.target.value)}
                    className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                  />
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="Harga per unit (Rp)"
                    value={tPrice}
                    onChange={(e) => setTPrice(e.target.value)}
                    className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                  />
                </div>

                <input
                  type="number"
                  placeholder="Biaya transaksi (Rp)"
                  value={tFee}
                  onChange={(e) => setTFee(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                />

                <div>
                  <label htmlFor="txn-date" className="mb-1 block text-label text-text-2">
                    Tanggal transaksi{tDate ? ` — ${formatDateID(tDate)}` : ""}
                  </label>
                  <DateField
                    id="txn-date"
                    value={tDate}
                    onChange={setTDate}
                    ariaLabel="Tanggal transaksi"
                    className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                  />
                </div>

                <select
                  value={tWalletId}
                  onChange={(e) => setTWalletId(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                >
                  <option value="">Jangan hubungkan ke dompet (opsional)</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      Hubungkan ke dompet: {w.name}
                    </option>
                  ))}
                </select>

<div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModal("none")}
                    className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
                  >
                    Simpan Transaksi
                  </button>
                </div>
              </form>
            )}

            {modal === "price" && priceAsset && (
              <form onSubmit={submitUpdatePrice} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Perbarui Harga {priceAsset.symbol}</h3>
                  <button
                    type="button"
                    aria-label="Tutup"
                    onClick={() => setModal("none")}
                    className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <p className="text-sm text-text-2">
                  Harga tercatat saat ini: <Money value={priceAsset.current} className="text-text" />
                </p>
                <div>
                  <label htmlFor="new-price" className="mb-1 block text-label text-text-2">
                    Harga terkini per unit (Rp)
                  </label>
                  <input
                    id="new-price"
                    type="number"
                    step="any"
                    min={0}
                    autoFocus
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModal("none")}
                    className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!Number(newPrice)}
                    className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
                  >
                    Simpan Harga
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
