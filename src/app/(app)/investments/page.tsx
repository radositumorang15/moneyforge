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
  Pencil,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import Link from "next/link";
import { Money } from "@/components/money";
import { getCached, setCached } from "@/lib/swr-cache";
import { useApp } from "@/components/providers";
import { DateField } from "@/components/date-field";
import { DcaPanel } from "@/components/dca-panel";
import { CATEGORY_PALETTE, formatPercentID, formatDateID, formatCompactIDR } from "@/lib/format";

const PRICE_SOURCE_LABELS: Record<string, string> = {
  manual: "Harga manual",
  auto: "Otomatis (kripto via CoinGecko)",
  coingecko: "Otomatis (CoinGecko)",
  broker: "Sekuritas / platform",
  exchange: "Bursa",
};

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
  baseCurrency: string;
  units: number;
  avgCost: number;
  totalCost: number;
  lastPrice: number;
  lastFxRate: number;
  lastPriceBase: number;
  lastPriceAt: string | null;
  priceSource: string;
  priceStale: boolean;
  marketValue: number;
  unrealizedPL: number;
  unrealizedPLPct: number;
  realizedPL: number;
  dividends: number;
};

type InvData = {
  baseCurrency: string;
  portfolios: { id: string; name: string; broker: string | null }[];
  assets: {
    id: string; type: string; symbol: string; name: string;
    currency: string; priceSource: string;
    lastPrice: number | null; lastFxRate: number;
  }[];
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
    tax: number;
    fxRate: number;
    assetCurrency: string;
    executedAt: string;
  }[];
  valueSeries: { date: string; marketValue: number; totalCost: number; estimated: boolean }[];
  allocations: {
    byType: { id: string; name: string; value: number; pct: number }[];
    byAsset: { id: string; name: string; value: number; pct: number }[];
    byPortfolio: { id: string; name: string; value: number; pct: number }[];
  };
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
  const { privacyMode } = useApp();
  const [data, setData] = useState<InvData | null>(null);
  const [wallets, setWallets] = useState<{ id: string; name: string }[]>([]);
  const [modal, setModal] = useState<"none" | "asset" | "txn" | "portfolio" | "price" | "edit-portfolio" | "edit-asset">("none");

  // Asset form
  const [aType, setAType] = useState("stock");
  const [aSymbol, setASymbol] = useState("");
  const [aName, setAName] = useState("");
  const [aPrice, setAPrice] = useState("");
  const [aCurrency, setACurrency] = useState<"IDR" | "USD">("IDR");
  const [aPriceSource, setAPriceSource] = useState("manual");
  const [aFx, setAFx] = useState("");
  const [formError, setFormError] = useState("");

  // Portfolio form
  const [pName, setPName] = useState("");
  const [pBroker, setPBroker] = useState("");

  // Txn form
  const [tPortfolioId, setTPortfolioId] = useState("");
  const [tAssetId, setTAssetId] = useState("");
  const [tKind, setTKind] = useState<"buy" | "sell" | "dividend" | "split" | "fee">("buy");
  const [tTax, setTTax] = useState("0");
  const [allocTab, setAllocTab] = useState<"byType" | "byAsset" | "byPortfolio">("byType");
  const [editPortfolio, setEditPortfolio] = useState<{ id: string; name: string; broker: string } | null>(null);
  const [editAsset, setEditAsset] = useState<{
    id: string; name: string; symbol: string; type: string;
    currency: "IDR" | "USD"; priceSource: string;
  } | null>(null);
  const [tQty, setTQty] = useState("");
  const [tPrice, setTPrice] = useState("");
  const [tFee, setTFee] = useState("0");
  const [tCurrency, setTCurrency] = useState<"IDR" | "USD">("IDR");
  const [tFx, setTFx] = useState("");
  const [tWalletId, setTWalletId] = useState("");
  const [tDate, setTDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Dialog perbarui harga (pengganti prompt)
  const [priceAsset, setPriceAsset] = useState<{
    id: string; symbol: string; current: number; currency: string; fxRate: number;
  } | null>(null);
  const [newPrice, setNewPrice] = useState("");
  const [newFx, setNewFx] = useState("");

  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [priceMessage, setPriceMessage] = useState("");
  const baseCurrency = data?.baseCurrency ?? "IDR";
  const selectedAsset = data?.assets.find((a) => a.id === tAssetId) ?? null;
  const txnIsForeign = selectedAsset != null && selectedAsset.currency !== baseCurrency;
  const assetIsForeign = aCurrency !== baseCurrency;

  const load = useCallback(async () => {
    const cachedInv = getCached<InvData>("investments:main");
    if (cachedInv) setData(cachedInv);

    const [invRes, wRes] = await Promise.all([
      fetch("/api/investments"),
      fetch("/api/wallets"),
    ]);
    if (invRes.ok) {
      const json: InvData = await invRes.json();
      setData(json);
      setCached("investments:main", json);
      if (json.portfolios[0] && !tPortfolioId) setTPortfolioId(json.portfolios[0].id);
      if (json.assets[0] && !tAssetId) {
        setTAssetId(json.assets[0].id);
        setTCurrency(json.assets[0].currency as "IDR" | "USD");
        if (json.assets[0].currency !== json.baseCurrency && json.assets[0].lastFxRate > 1) {
          setTFx(String(json.assets[0].lastFxRate));
        }
      }
    }
    if (wRes.ok) {
      const wj = await wRes.json();
      setWallets(wj.wallets ?? []);
    }
  }, [tPortfolioId, tAssetId]);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(body: Record<string, unknown>): Promise<boolean> {
    setFormError("");
    try {
      const res = await fetch("/api/investments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFormError(data.error || "Gagal menyimpan data investasi.");
        return false;
      }
      return true;
    } catch {
      setFormError("Terjadi kesalahan jaringan.");
      return false;
    }
  }

  async function createPortfolio(e: React.FormEvent) {
    e.preventDefault();
    if (!pName.trim()) return;
    const ok = await postAction({
      action: "create_portfolio",
      name: pName,
      broker: pBroker || undefined,
    });
    if (!ok) return;
    setPName("");
    setPBroker("");
    setModal("none");
    load();
  }

  async function createAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!aSymbol.trim() || !aName.trim()) return;
    if (assetIsForeign && aPrice && !(Number(aFx) > 0)) {
      setFormError(`Kurs ${aCurrency} ke ${baseCurrency} wajib diisi bila harga awal dicatat.`);
      return;
    }
    const ok = await postAction({
      action: "create_asset",
      type: aType,
      symbol: aSymbol.trim().toUpperCase(),
      name: aName.trim(),
      currency: aCurrency,
      priceSource: aPriceSource,
      lastPrice: aPrice ? Number(aPrice) : undefined,
      fxRate: assetIsForeign && aFx ? Number(aFx) : undefined,
    });
    if (!ok) return;
    setASymbol("");
    setAName("");
    setAPrice("");
    setAFx("");
    setModal("none");
    load();
  }

  async function recordTxn(e: React.FormEvent) {
    e.preventDefault();
    if (!tPortfolioId || !tAssetId) return;
    if (tKind !== "split" && !tWalletId) {
      setFormError(
        tKind === "buy" || tKind === "fee"
          ? "Pilih dompet sumber agar saldo dompet berkurang."
          : "Pilih dompet tujuan agar hasil masuk ke dompet."
      );
      return;
    }
    if (tKind === "split" && !(Number(tQty) > 0)) {
      setFormError("Rasio split harus lebih dari 0 (mis. 2 untuk split 1:2, 0,5 untuk reverse split).");
      return;
    }
    if (tKind === "fee" && Number(tFee) + Number(tTax) <= 0) {
      setFormError("Biaya/pajak harus lebih dari 0.");
      return;
    }
    if (
      (tKind === "buy" || tKind === "sell" || tKind === "dividend") &&
      (!(Number(tQty) > 0) || !(Number(tPrice) > 0))
    ) {
      setFormError("Jumlah unit dan harga per unit harus lebih dari 0.");
      return;
    }
    if (tKind !== "split" && txnIsForeign && !(Number(tFx) > 0)) {
      setFormError(
        `Kurs ${selectedAsset?.currency} ke ${baseCurrency} wajib diisi untuk aset ini.`
      );
      return;
    }
    const ok = await postAction({
      action: "record_transaction",
      portfolioId: tPortfolioId,
      assetId: tAssetId,
      kind: tKind,
      quantity: tKind === "fee" ? 0 : Number(tQty),
      price: tKind === "split" || tKind === "fee" ? 0 : Number(tPrice),
      fee: Number(tFee) || 0,
      tax: Number(tTax) || 0,
      fxRate: txnIsForeign ? Number(tFx) : undefined,
      sourceWalletId: tWalletId || null,
      executedAt: tDate ? new Date(`${tDate}T12:00:00`).toISOString() : undefined,
    });
    if (!ok) return;
    setTQty("");
    setTPrice("");
    setTFee("0");
    setTTax("0");
    setModal("none");
    load();
  }

  function openUpdatePrice(p: Position) {
    setPriceAsset({
      id: p.assetId,
      symbol: p.symbol,
      current: p.lastPrice,
      currency: p.currency,
      fxRate: p.lastFxRate,
    });
    setNewPrice(String(p.lastPrice || ""));
    setNewFx(p.currency !== baseCurrency && p.lastFxRate > 1 ? String(p.lastFxRate) : "");
    setFormError("");
    setModal("price");
  }

  async function submitUpdatePrice(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(newPrice);
    if (!priceAsset || !num || num <= 0) return;
    const isForeign = priceAsset.currency !== baseCurrency;
    if (isForeign && !(Number(newFx) > 0)) {
      setFormError(`Kurs ${priceAsset.currency} ke ${baseCurrency} wajib diisi.`);
      return;
    }
    const ok = await postAction({
      action: "update_price",
      assetId: priceAsset.id,
      price: num,
      fxRate: isForeign ? Number(newFx) : undefined,
    });
    if (!ok) return;
    setPriceAsset(null);
    setModal("none");
    load();
  }

  async function deleteInvTxn(id: string) {
    if (!confirm("Hapus transaksi investasi ini? Transaksi dompet terkait juga dihapus agar saldo kembali.")) return;
    const ok = await postAction({ action: "delete_transaction", id });
    if (ok) load();
  }

  const allocation = (data?.allocations?.[allocTab] ?? []).map((a, idx) => ({
    ...a,
    color: CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
  }));
  const valueSeries = data?.valueSeries ?? [];
  const seriesEstimated = valueSeries.some((v) => v.estimated);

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
              onClick={() => { setFormError(""); setModal("portfolio"); }}
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white"
            >
              <Briefcase className="size-3.5" />
              + Portofolio
            </button>
            <button
              type="button"
              onClick={() => { setFormError(""); setModal("asset"); }}
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white"
            >
              <Plus className="size-3.5" />
              + Aset
            </button>
            <button
              type="button"
              disabled={refreshingPrices}
              onClick={async () => {
                setRefreshingPrices(true);
                setPriceMessage("");
                try {
                  const res = await fetch("/api/investments", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "refresh_prices" }),
                  });
                  const json = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    setPriceMessage(json.error || "Gagal memperbarui harga otomatis.");
                  } else {
                    const errs: string[] = json.priceErrors ?? [];
                    setPriceMessage(
                      `${json.pricesUpdated ?? 0} harga otomatis diperbarui.` +
                        (errs.length ? ` Catatan: ${errs.join("; ")}` : "")
                    );
                    load();
                  }
                } catch {
                  setPriceMessage("Terjadi kesalahan jaringan saat memperbarui harga.");
                } finally {
                  setRefreshingPrices(false);
                }
              }}
              className="glass flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white disabled:opacity-60"
            >
              <RefreshCw className="size-3.5" />
              {refreshingPrices ? "Memperbarui..." : "Harga Otomatis"}
            </button>
            <button
              type="button"
              onClick={() => { setFormError(""); setModal("txn"); }}
              className="flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-ink shadow-xs"
            >
              <TrendingUp className="size-3.5" />
              Catat Beli/Jual
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:max-w-xl sm:grid-cols-3">
          <div className="glass min-w-0 rounded-tile p-3">
            <p className="truncate text-[11px] text-white/75">Untung/Rugi Belum Terealisasi</p>
            <Money value={sum?.totalUnrealizedPL ?? 0} showPlus className="mt-1 block truncate text-sm sm:text-base" />
          </div>
          <div className="glass min-w-0 rounded-tile p-3">
            <p className="truncate text-[11px] text-white/75">Untung/Rugi Terealisasi</p>
            <Money value={sum?.totalRealizedPL ?? 0} showPlus className="mt-1 block truncate text-sm sm:text-base" />
          </div>
          <div className="glass col-span-2 min-w-0 rounded-tile p-3 sm:col-span-1">
            <p className="truncate text-[11px] text-white/75">Dividen / Kupon</p>
            <Money value={sum?.totalDividends ?? 0} className="mt-1 block truncate text-sm sm:text-base" />
          </div>
        </div>
      </section>

      {/* Main Sheet */}
      <div className="relative -mt-6 space-y-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none">
        {priceMessage && (
          <p className="rounded-tile bg-surface-2 px-4 py-3 text-sm text-text-2" role="status">
            {priceMessage}
          </p>
        )}
        {formError && modal === "none" && (
          <p className="rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
            {formError}
          </p>
        )}
        {/* Disclaimer per PRD Section 7 */}
        <div className="flex items-center gap-2.5 rounded-tile bg-surface-2 px-4 py-3 text-caption text-text-2 md:bg-surface md:shadow-xs dark:border dark:border-line">
          <Info className="size-4 shrink-0 text-accent" />
          Data portofolio bersifat informasi pencatatan pribadi (metode harga rata-rata) dan bukan merupakan saran investasi.
        </div>

        <DcaPanel
          currency={baseCurrency}
          assets={data?.assets ?? []}
          portfolios={data?.portfolios ?? []}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Holdings: Daftar kartu pada < 640px, tabel pada >= 640px (sesuai DESIGN.md 9.5) */}
          <section className="@container md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-8 dark:md:border dark:md:border-line dark:md:shadow-none">
            <h2 className="mb-4 text-lg font-semibold">Kepemilikan Aset</h2>
            {!data || data.positions.length === 0 ? (
              <div className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
                Belum ada kepemilikan aset. Tambahkan aset (mis. BBCA, RDPT, Emas, BTC) lalu catat transaksi beli.
              </div>
            ) : (
              <>
                {/* Mobile (< 640px): Daftar kartu */}
                <div className="space-y-3 sm:hidden">
                  {data.positions.map((p) => (
                    <div
                      key={`${p.portfolioId}-${p.assetId}-card`}
                      className="rounded-tile bg-surface-2 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/investments/${p.assetId}`}
                            className="text-base font-semibold text-accent hover:underline"
                          >
                            {p.symbol}
                          </Link>
                          <p className="truncate text-caption text-text-2">
                            {p.name} · {ASSET_TYPE_LABELS[p.type] ?? p.type}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <Money value={p.marketValue} currency={baseCurrency} className="text-base" />
                          <p
                            className={`text-caption font-semibold ${
                              p.unrealizedPL >= 0 ? "text-positive" : "text-negative"
                            }`}
                          >
                            {p.unrealizedPL >= 0 ? "↗" : "↘"} {formatPercentID(p.unrealizedPLPct)}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-caption">
                        <div className="min-w-0">
                          <p className="text-text-2">Unit &amp; Rata-rata</p>
                          <p className="mt-0.5 truncate font-medium tabular">
                            {p.units.toLocaleString("id-ID", { maximumFractionDigits: 4 })} @{" "}
                            <Money value={p.avgCost} currency={baseCurrency} className="text-caption font-medium" />
                          </p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-text-2">Harga Kini</p>
                          <button
                            type="button"
                            onClick={() => openUpdatePrice(p)}
                            className="mt-0.5 inline-flex min-h-8 items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-medium hover:bg-ember-100 hover:text-ember-700"
                          >
                            <Money value={p.lastPrice} currency={p.currency} className="text-xs" />
                            <RefreshCw className="size-3" />
                          </button>
                        </div>
                      </div>
                      {p.priceStale && (
                        <span className="mt-2 inline-block rounded-full bg-negative/10 px-2.5 py-0.5 text-[11px] font-semibold text-negative">
                          Harga usang
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop (>= 640px): Tabel */}
                <div className="hidden max-w-full overflow-x-auto sm:block">
                  <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-caption text-text-2">
                      <th className="pb-2.5 font-medium">Aset</th>
                      <th className="pb-2.5 font-medium text-right">Unit</th>
                      <th className="pb-2.5 font-medium text-right">Harga Rata-rata ({baseCurrency})</th>
                      <th className="pb-2.5 font-medium text-right">Harga Kini</th>
                      <th className="pb-2.5 font-medium text-right">Nilai Pasar ({baseCurrency})</th>
                      <th className="pb-2.5 font-medium text-right">Untung/Rugi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.positions.map((p) => (
                      <tr key={`${p.portfolioId}-${p.assetId}`} className="hover:bg-surface-2/60">
                        <td className="py-3">
                          <Link href={`/investments/${p.assetId}`} className="font-semibold text-accent hover:underline">
                            {p.symbol}
                          </Link>
                          <p className="text-caption text-text-2">
                            {p.name} · {ASSET_TYPE_LABELS[p.type] ?? p.type} · {p.currency}
                            {" · "}{p.portfolioName}
                          </p>
                        </td>
                        <td className="py-3 text-right tabular">
                          {p.units.toLocaleString("id-ID", { maximumFractionDigits: 4 })}
                        </td>
                        <td className="py-3 text-right">
                          <Money value={p.avgCost} currency={baseCurrency} className="font-normal" />
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openUpdatePrice(p)}
                            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium hover:bg-ember-100 hover:text-ember-700"
                            title="Klik untuk memperbarui harga manual"
                          >
                            <Money value={p.lastPrice} currency={p.currency} className="text-xs" />
                            <RefreshCw className="size-3" />
                          </button>
                          {p.currency !== baseCurrency && (
                            <span className="block text-caption text-text-2">
                              ≈ <Money value={p.lastPriceBase} currency={baseCurrency} className="text-caption font-normal" />
                              {" "}(kurs {p.lastFxRate.toLocaleString("id-ID")})
                            </span>
                          )}
                          <span className="block text-caption text-text-2">
                            {p.lastPriceAt
                              ? `Diperbarui ${formatDateID(p.lastPriceAt)}`
                              : "Harga belum dicatat"}
                            {" · "}
                            {PRICE_SOURCE_LABELS[p.priceSource] ?? p.priceSource}
                          </span>
                          {p.priceStale && (
                            <span className="mt-0.5 inline-block rounded-full bg-negative/10 px-2 py-0.5 text-[11px] font-semibold text-negative">
                              Harga usang
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <Money value={p.marketValue} currency={baseCurrency} />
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
              </>
            )}
          </section>

          {/* Allocation Donut */}
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line dark:md:shadow-none">
            <h2 className="mb-3 text-lg font-semibold">Alokasi Aset</h2>
            <div className="mb-3 flex gap-1.5" role="tablist" aria-label="Jenis alokasi">
              {(
                [
                  { id: "byType", label: "Per Tipe" },
                  { id: "byAsset", label: "Per Aset" },
                  { id: "byPortfolio", label: "Per Portofolio" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={allocTab === tab.id}
                  onClick={() => setAllocTab(tab.id)}
                  className={`h-8 rounded-full px-3 text-xs font-semibold transition ${
                    allocTab === tab.id
                      ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                      : "bg-surface-2 text-text-2"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {allocation.length === 0 ? (
              <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                Grafik alokasi muncul setelah kamu mencatat pembelian aset.
              </p>
            ) : (
              <>
                <div className="h-52 w-full min-w-0 overflow-hidden">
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
                        formatter={(v: number) =>
                          privacyMode ? "••••••" : `Rp ${Math.round(v).toLocaleString("id-ID")}`
                        }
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
                      <span className="flex items-center gap-2">
                        <span className="text-caption text-text-2">{formatPercentID(a.pct)}</span>
                        <Money value={a.value} className="text-xs" />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        {/* Grafik nilai vs modal (FR-I8) */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
          <h2 className="mb-1 text-lg font-semibold">Nilai Portofolio vs Modal</h2>
          <p className="mb-4 text-caption text-text-2">
            Dihitung dari riwayat transaksi dan riwayat harga yang tercatat.
            {seriesEstimated &&
              " Pada tanggal tanpa riwayat harga, nilai dianggap sama dengan modal (belum ada data harga), jadi garis nilai bisa tampak datar di awal."}
          </p>
          {valueSeries.length < 2 ? (
            <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
              Grafik muncul setelah ada transaksi investasi dan harga tercatat
              pada minimal dua tanggal berbeda. Perbarui harga aset secara
              berkala agar riwayatnya terisi.
            </p>
          ) : (
            <div className="h-64 w-full min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={valueSeries}>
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
                    tickFormatter={(v: number) => (privacyMode ? "•••" : formatCompactIDR(v))}
                    tick={{ fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <RechartsTooltip
                    formatter={(v: number, name: string) => [
                      privacyMode ? "••••••" : `Rp ${Math.round(v).toLocaleString("id-ID")}`,
                      name,
                    ]}
                    labelFormatter={(v) => formatDateID(String(v))}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="marketValue" name="Nilai pasar" stroke="#E2541B" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="totalCost" name="Modal (avg cost)" stroke="#2F6FEB" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Kelola portofolio & katalog aset */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-lg font-semibold">Portofolio</h2>
            {!data || data.portfolios.length === 0 ? (
              <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                Belum ada portofolio.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.portfolios.map((pf) => {
                  const pfPositions = data.positions.filter((x) => x.portfolioId === pf.id);
                  const pfValue = pfPositions.reduce((sum, x) => sum + x.marketValue, 0);
                  return (
                    <li key={pf.id} className="flex items-center justify-between gap-2 rounded-tile bg-surface-2 px-3.5 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {pf.name}{pf.broker ? ` · ${pf.broker}` : ""}
                        </span>
                        <span className="block text-caption text-text-2">
                          {pfPositions.length} posisi · <Money value={pfValue} currency={baseCurrency} className="text-caption" />
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          aria-label={`Edit portofolio ${pf.name}`}
                          onClick={() => {
                            setEditPortfolio({ id: pf.id, name: pf.name, broker: pf.broker ?? "" });
                            setFormError("");
                            setModal("edit-portfolio");
                          }}
                          className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus portofolio ${pf.name}`}
                          onClick={async () => {
                            if (!confirm(`Hapus portofolio "${pf.name}"? Portofolio yang masih punya transaksi tidak dapat dihapus.`)) return;
                            const ok = await postAction({ action: "delete_portfolio", id: pf.id });
                            if (ok) load();
                          }}
                          className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-lg font-semibold">Katalog Aset</h2>
            {!data || data.assets.length === 0 ? (
              <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                Belum ada aset di katalog.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.assets.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-tile bg-surface-2 px-3.5 py-2.5">
                    <span className="min-w-0">
                      <Link href={`/investments/${a.id}`} className="block truncate font-medium text-accent hover:underline">
                        {a.symbol} — {a.name}
                      </Link>
                      <span className="block text-caption text-text-2">
                        {ASSET_TYPE_LABELS[a.type] ?? a.type} · {a.currency} ·{" "}
                        {PRICE_SOURCE_LABELS[a.priceSource] ?? a.priceSource}
                        {a.lastPrice != null && (
                          <> · <Money value={a.lastPrice} currency={a.currency} className="text-caption" /></>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        aria-label={`Edit aset ${a.symbol}`}
                        onClick={() => {
                          setEditAsset({
                            id: a.id, name: a.name, symbol: a.symbol, type: a.type,
                            currency: a.currency as "IDR" | "USD", priceSource: a.priceSource,
                          });
                          setFormError("");
                          setModal("edit-asset");
                        }}
                        className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus aset ${a.symbol}`}
                        onClick={async () => {
                          if (!confirm(`Hapus aset "${a.symbol}" dari katalog? Aset yang masih punya transaksi tidak dapat dihapus.`)) return;
                          const ok = await postAction({ action: "delete_asset", id: a.id });
                          if (ok) load();
                        }}
                        className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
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
                      <span className="uppercase text-accent">{{ buy: "Beli", sell: "Jual", dividend: "Dividen", split: "Split", fee: "Biaya" }[t.kind] ?? t.kind}</span> · {t.assetSymbol} ({t.assetName})
                    </p>
                    <p className="text-caption text-text-2">
                      {formatDateID(t.executedAt)} · {t.portfolioName} · {t.quantity} unit @{" "}
                      <Money value={t.price} currency={t.assetCurrency} className="font-normal" />
                      {t.assetCurrency !== baseCurrency
                        ? ` (kurs ${t.fxRate.toLocaleString("id-ID")})`
                        : ""}
                      {t.fee > 0 && <> · biaya <Money value={t.fee} currency={baseCurrency} className="font-normal" /></>}
                      {t.tax > 0 && <> · pajak <Money value={t.tax} currency={baseCurrency} className="font-normal" /></>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Money value={t.quantity * t.price * (t.fxRate || 1)} currency={baseCurrency} />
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
            {formError && (
              <p className="mb-4 rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
                {formError}
              </p>
            )}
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
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-label text-text-2">Mata uang aset</span>
                    <select
                      value={aCurrency}
                      onChange={(e) => setACurrency(e.target.value as "IDR" | "USD")}
                      className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
                    >
                      <option value="IDR">IDR — Rupiah</option>
                      <option value="USD">USD — Dolar AS</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-label text-text-2">Sumber harga</span>
                    <select
                      value={aPriceSource}
                      onChange={(e) => setAPriceSource(e.target.value)}
                      className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base"
                    >
                      {Object.entries(PRICE_SOURCE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <input
                  type="number"
                  step="any"
                  min={0}
                  placeholder={`Harga terkini (${aCurrency}, opsional)`}
                  value={aPrice}
                  onChange={(e) => setAPrice(e.target.value)}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                {assetIsForeign && (
                  <div>
                    <label htmlFor="asset-fx" className="mb-1 block text-label text-text-2">
                      Kurs {aCurrency} ke {baseCurrency} (wajib bila harga diisi)
                    </label>
                    <input
                      id="asset-fx"
                      type="number"
                      step="any"
                      min={0}
                      placeholder={baseCurrency === "IDR" ? "mis. 16000" : "mis. 0,0000625"}
                      value={aFx}
                      onChange={(e) => setAFx(e.target.value)}
                      className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular"
                    />
                  </div>
                )}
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
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: "buy", label: "Beli" },
                      { id: "sell", label: "Jual" },
                      { id: "dividend", label: "Dividen" },
                      { id: "split", label: "Split" },
                      { id: "fee", label: "Biaya" },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setTKind(k.id)}
                      className={`h-10 rounded-full text-xs font-semibold uppercase ${
                        tKind === k.id
                          ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                          : "bg-surface-2 text-text-2"
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                {tKind === "split" && (
                  <p className="text-caption text-text-2">
                    Split saham: isi rasio pengali unit. Contoh split 1:2 isi 2
                    (unit menjadi 2x, harga rata-rata menjadi separuh); reverse
                    split 10:1 isi 0,1. Tidak ada arus kas dompet.
                  </p>
                )}
                {tKind === "fee" && (
                  <p className="text-caption text-text-2">
                    Biaya/pajak mandiri (mis. biaya platform tahunan) dicatat
                    sebagai pengeluaran dari dompet dan mengurangi keuntungan
                    terealisasi posisi ini.
                  </p>
                )}
                {tKind === "dividend" && (
                  <p className="text-caption text-text-2">
                    Dividen/kupon: jumlah unit = unit yang menerima dividen,
                    harga = dividen per unit. Hasil bersih masuk ke dompet tujuan.
                  </p>
                )}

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

                <div className="grid grid-cols-[1fr_2fr] gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-label text-text-2">Mata uang</span>
                    <select
                      value={tCurrency}
                      onChange={(e) => {
                        const cur = e.target.value as "IDR" | "USD";
                        setTCurrency(cur);
                        const first = data?.assets.find((a) => a.currency === cur);
                        setTAssetId(first?.id ?? "");
                        if (first && first.currency !== baseCurrency && first.lastFxRate > 1) {
                          setTFx(String(first.lastFxRate));
                        } else {
                          setTFx("");
                        }
                      }}
                      className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                    >
                      <option value="IDR">IDR</option>
                      <option value="USD">USD</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-label text-text-2">Aset</span>
                    <select
                      value={tAssetId}
                      onChange={(e) => {
                        setTAssetId(e.target.value);
                        const a = data?.assets.find((x) => x.id === e.target.value);
                        if (a) {
                          setTCurrency(a.currency as "IDR" | "USD");
                          setTFx(
                            a.currency !== baseCurrency && a.lastFxRate > 1
                              ? String(a.lastFxRate)
                              : ""
                          );
                        }
                      }}
                      className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                    >
                      {(data?.assets.filter((a) => a.currency === tCurrency).length ?? 0) === 0 && (
                        <option value="">Belum ada aset {tCurrency}</option>
                      )}
                      {data?.assets
                        .filter((a) => a.currency === tCurrency)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.symbol} — {a.name} ({a.currency})
                          </option>
                        ))}
                    </select>
                  </label>
                </div>

                {tKind !== "fee" && (
                  <div className={`grid gap-2.5 ${tKind === "split" ? "grid-cols-1" : "grid-cols-2"}`}>
                    <input
                      type="number"
                      step="any"
                      required
                      min={0}
                      placeholder={tKind === "split" ? "Rasio split (mis. 2 atau 0,5)" : "Jumlah unit"}
                      aria-label={tKind === "split" ? "Rasio split" : "Jumlah unit"}
                      value={tQty}
                      onChange={(e) => setTQty(e.target.value)}
                      className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                    />
                    {tKind !== "split" && (
                      <input
                        type="number"
                        step="any"
                        min={0}
                        required
                        placeholder={`Harga per unit (${selectedAsset?.currency ?? tCurrency})`}
                        aria-label="Harga per unit"
                        value={tPrice}
                        onChange={(e) => setTPrice(e.target.value)}
                        className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                      />
                    )}
                  </div>
                )}

                {txnIsForeign && (
                  <div>
                    <label htmlFor="txn-fx" className="mb-1 block text-label text-text-2">
                      Kurs {selectedAsset?.currency} ke {baseCurrency} saat transaksi
                    </label>
                    <input
                      id="txn-fx"
                      type="number"
                      step="any"
                      min={0}
                      required
                      placeholder={baseCurrency === "IDR" ? "mis. 16000" : "mis. 0,0000625"}
                      value={tFx}
                      onChange={(e) => setTFx(e.target.value)}
                      className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm tabular"
                    />
                    {Number(tQty) > 0 && Number(tPrice) > 0 && Number(tFx) > 0 && (
                      <p className="mt-1.5 text-caption text-text-2">
                        Nilai dalam {baseCurrency}:{" "}
                        <Money
                          value={Number(tQty) * Number(tPrice) * Number(tFx)}
                          currency={baseCurrency}
                          className="text-caption"
                        />
                      </p>
                    )}
                  </div>
                )}

                {tKind !== "split" && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      min={0}
                      placeholder={`Biaya (${baseCurrency})`}
                      aria-label="Biaya transaksi"
                      value={tFee}
                      onChange={(e) => setTFee(e.target.value)}
                      className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder={`Pajak (${baseCurrency})`}
                      aria-label="Pajak transaksi"
                      value={tTax}
                      onChange={(e) => setTTax(e.target.value)}
                      className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm"
                    />
                  </div>
                )}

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

                {tKind !== "split" && (
                <select
                  value={tWalletId}
                  onChange={(e) => setTWalletId(e.target.value)}
                  className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3 text-sm"
                >
                  <option value="">Pilih dompet {tKind === "buy" || tKind === "fee" ? "sumber" : "tujuan hasil"} (wajib)</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                )}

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
                  Harga tercatat saat ini:{" "}
                  <Money value={priceAsset.current} currency={priceAsset.currency} className="text-text" />
                  {priceAsset.currency !== baseCurrency
                    ? ` (kurs ${priceAsset.fxRate.toLocaleString("id-ID")} ke ${baseCurrency})`
                    : ""}
                </p>
                <div>
                  <label htmlFor="new-price" className="mb-1 block text-label text-text-2">
                    Harga terkini per unit ({priceAsset.currency})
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
                {priceAsset.currency !== baseCurrency && (
                  <div>
                    <label htmlFor="new-fx" className="mb-1 block text-label text-text-2">
                      Kurs {priceAsset.currency} ke {baseCurrency} saat ini
                    </label>
                    <input
                      id="new-fx"
                      type="number"
                      step="any"
                      min={0}
                      value={newFx}
                      onChange={(e) => setNewFx(e.target.value)}
                      placeholder={baseCurrency === "IDR" ? "mis. 16000" : "mis. 0,0000625"}
                      className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular focus:border-accent focus:outline-none"
                    />
                  </div>
                )}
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

            {modal === "edit-portfolio" && editPortfolio && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction({
                    action: "update_portfolio",
                    id: editPortfolio.id,
                    name: editPortfolio.name.trim(),
                    broker: editPortfolio.broker.trim() || null,
                  });
                  if (ok) { setModal("none"); load(); }
                }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Edit Portofolio</h3>
                  <button type="button" aria-label="Tutup" onClick={() => setModal("none")} className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2">
                    <X className="size-4" />
                  </button>
                </div>
                <input
                  required
                  aria-label="Nama portofolio"
                  placeholder="Nama portofolio"
                  value={editPortfolio.name}
                  onChange={(e) => setEditPortfolio({ ...editPortfolio, name: e.target.value })}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                <input
                  aria-label="Broker / platform"
                  placeholder="Broker / platform (opsional)"
                  value={editPortfolio.broker}
                  onChange={(e) => setEditPortfolio({ ...editPortfolio, broker: e.target.value })}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                <button type="submit" className="h-12 w-full rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink">
                  Simpan Portofolio
                </button>
              </form>
            )}

            {modal === "edit-asset" && editAsset && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await postAction({
                    action: "update_asset",
                    id: editAsset.id,
                    name: editAsset.name.trim(),
                    symbol: editAsset.symbol.trim().toUpperCase(),
                    type: editAsset.type,
                    currency: editAsset.currency,
                    priceSource: editAsset.priceSource,
                  });
                  if (ok) { setModal("none"); load(); }
                }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Edit Aset</h3>
                  <button type="button" aria-label="Tutup" onClick={() => setModal("none")} className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2">
                    <X className="size-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    required
                    aria-label="Kode aset"
                    placeholder="Kode (mis. BBCA)"
                    value={editAsset.symbol}
                    onChange={(e) => setEditAsset({ ...editAsset, symbol: e.target.value })}
                    className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base uppercase"
                  />
                  <select
                    aria-label="Tipe aset"
                    value={editAsset.type}
                    onChange={(e) => setEditAsset({ ...editAsset, type: e.target.value })}
                    className="h-12 rounded-tile border border-line bg-surface-2 px-3 text-sm"
                  >
                    {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <input
                  required
                  aria-label="Nama aset"
                  placeholder="Nama aset"
                  value={editAsset.name}
                  onChange={(e) => setEditAsset({ ...editAsset, name: e.target.value })}
                  className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    aria-label="Mata uang aset"
                    value={editAsset.currency}
                    onChange={(e) => setEditAsset({ ...editAsset, currency: e.target.value as "IDR" | "USD" })}
                    className="h-12 rounded-tile border border-line bg-surface-2 px-3 text-sm"
                  >
                    <option value="IDR">IDR</option>
                    <option value="USD">USD</option>
                  </select>
                  <select
                    aria-label="Sumber harga"
                    value={editAsset.priceSource}
                    onChange={(e) => setEditAsset({ ...editAsset, priceSource: e.target.value })}
                    className="h-12 rounded-tile border border-line bg-surface-2 px-3 text-sm"
                  >
                    {Object.entries(PRICE_SOURCE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <p className="text-caption text-text-2">
                  Mengubah mata uang aset tidak mengonversi harga/transaksi lama;
                  pastikan harga kini dan kurs diperbarui setelahnya.
                </p>
                <button type="submit" className="h-12 w-full rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink">
                  Simpan Aset
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
