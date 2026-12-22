"use client";

import { useEffect, useState, useCallback } from "react";
import { Download, FileText } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  Legend,
} from "recharts";
import { Money } from "@/components/money";
import { getCached, setCached } from "@/lib/swr-cache";
import { useApp } from "@/components/providers";
import { DateField, MonthField } from "@/components/date-field";
import {
  formatCompactIDR,
  formatPercentID,
  formatMonthYearFromPeriodID,
  formatDateID,
} from "@/lib/format";

type Breakdown = { id: string; name: string; color: string; value: number; pct: number };

type ReportData = {
  rangeMonths: number;
  period: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
    savingsRatio: number;
    avgSavingsRatio: number;
  };
  monthly: {
    key: string;
    label: string;
    fullLabel: string;
    income: number;
    expense: number;
    net: number;
    savingsRatio: number;
  }[];
  expenseBreakdown: Breakdown[];
  incomeBreakdown: Breakdown[];
  byWallet: {
    id: string; name: string; type: string; balance: number;
    income: number; expense: number; net: number;
  }[];
  byTag: { name: string; income: number; expense: number; net: number }[];
  byMerchant: { name: string; income: number; expense: number; net: number; count: number }[];
  monthSummary: {
    label: string;
    income: number;
    expense: number;
    net: number;
    savingsRatio: number;
    largestCategory: { name: string; value: number; pct: number; prevValue: number } | null;
    previous: { income: number; expense: number; net: number };
    incomeDeltaPct: number;
    expenseDeltaPct: number;
  };
};

function BreakdownSection({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: Breakdown[];
  emptyText: string;
}) {
  const { privacyMode } = useApp();
  return (
    <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
          {emptyText}
        </p>
      ) : (
        <>
          <div className="h-52 w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={items} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={2}>
                  {items.map((item) => (
                    <Cell key={item.id} fill={item.color} />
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
            {items.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="truncate">{c.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-caption text-text-2">{formatPercentID(c.pct)}</span>
                  <Money value={c.value} className="text-xs" />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function ReportsPage() {
  const { t, privacyMode } = useApp();
  const [months, setMonths] = useState(6);
  const [periodMonth, setPeriodMonth] = useState(""); // yyyy-mm, kosong = periode berjalan
  const [rangeMode, setRangeMode] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ months: String(months) });
    if (rangeMode && fromDate && toDate) {
      params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
      params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
    } else if (periodMonth) {
      params.set("period", `${periodMonth}-01`);
    }
    const cacheKey = `reports:${params.toString()}`;
    const cached = getCached<ReportData>(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setLoadError("");
    try {
      const res = await fetch(`/api/reports?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setData(json);
      setCached(cacheKey, json);
    } catch (err) {
      if (!cached) {
        setLoadError(
          err instanceof Error && err.message
            ? `Gagal memuat laporan: ${err.message}`
            : "Gagal memuat laporan. Periksa koneksi lalu coba lagi."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [months, periodMonth, rangeMode, fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  const ms = data?.monthSummary;
  const monthly = data?.monthly ?? [];
  const maxMonthly = monthly.reduce((m, row) => Math.max(m, row.income, row.expense), 0);
  const yMax = Math.max(maxMonthly, 100_000);
  const allZero = monthly.length > 0 && maxMonthly === 0;
  const pdfHref = `/api/export?format=pdf&months=${months}${periodMonth && !rangeMode ? `&period=${periodMonth}-01` : ""}`;
  const deltaText = (v: number) =>
    `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")}%`;

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              {t("reportsTitle")}
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              {data
                ? `${data.periodLabel} · ${formatDateID(data.periodStart)} – ${formatDateID(data.periodEnd)}`
                : "Arus kas bulanan, rasio tabungan, dan distribusi kategori"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[6, 12].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMonths(m)}
                className={`h-9 rounded-full px-4 text-xs font-semibold transition ${
                  months === m ? "bg-white text-ink" : "glass text-white"
                }`}
              >
                {m} Bulan
              </button>
            ))}
            <a href="/api/export?format=csv" className="glass flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white">
              <Download className="size-3.5" /> CSV
            </a>
            <a href={pdfHref} className="glass flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white">
              <FileText className="size-3.5" /> PDF
            </a>
          </div>
        </div>

        {/* Pemilih periode / rentang */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="glass flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
            <span>
              Periode:{" "}
              <strong>
                {rangeMode
                  ? "Rentang pilihan"
                  : periodMonth
                    ? formatMonthYearFromPeriodID(`${periodMonth}-01`)
                    : "Periode berjalan"}
              </strong>
            </span>
            <MonthField
              value={periodMonth || new Date().toISOString().slice(0, 7)}
              onChange={(v) => {
                setPeriodMonth(v);
                setRangeMode(false);
              }}
              ariaLabel="Pilih bulan laporan"
              className="grid size-8 place-items-center rounded-full bg-white/20 text-white"
            />
            {periodMonth && !rangeMode && (
              <button type="button" onClick={() => setPeriodMonth("")} className="underline">
                Ke periode berjalan
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setRangeMode((v) => !v)}
            aria-pressed={rangeMode}
            className={`h-9 rounded-full px-4 text-xs font-semibold transition ${
              rangeMode ? "bg-white text-ink" : "glass text-white"
            }`}
          >
            Rentang tanggal
          </button>
          {rangeMode && (
            <span className="glass flex flex-wrap items-center gap-2 rounded-tile px-3 py-2 text-xs">
              <DateField
                value={fromDate}
                max={toDate || undefined}
                onChange={setFromDate}
                ariaLabel="Dari tanggal laporan"
                allowClear
                className="h-9 rounded-full bg-white/20 px-3 text-white"
              />
              <span>s.d.</span>
              <DateField
                value={toDate}
                min={fromDate || undefined}
                onChange={setToDate}
                ariaLabel="Sampai tanggal laporan"
                allowClear
                className="h-9 rounded-full bg-white/20 px-3 text-white"
              />
              {(!fromDate || !toDate) && <span>Pilih kedua tanggal untuk menerapkan rentang.</span>}
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Pemasukan Periode</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.totalIncome ?? 0} className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Pengeluaran Periode</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.totalExpense ?? 0} className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Arus Kas Bersih</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.netCashflow ?? 0} showPlus className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Rasio Tabungan</p>
            <p className="mt-1 text-lg font-semibold tabular">
              {s ? `${s.savingsRatio.toFixed(1).replace(".", ",")}%` : "0%"}
            </p>
          </div>
        </div>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        {loadError && (
          <div className="rounded-tile bg-negative/10 p-6 text-center text-sm text-negative lg:col-span-12" role="alert">
            <p>{loadError}</p>
            <button type="button" onClick={load} className="mt-3 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink">
              Coba lagi
            </button>
          </div>
        )}

        {/* Ringkasan akhir bulan */}
        {ms && !rangeMode && (
          <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-12 dark:md:border dark:md:border-line">
            <h2 className="mb-3 text-lg font-semibold">Ringkasan {ms.label}</h2>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <p className="rounded-tile bg-surface-2 p-3.5">
                Pemasukan <Money value={ms.income} className="font-semibold" />{" "}
                <span className={ms.incomeDeltaPct >= 0 ? "text-positive" : "text-negative"}>
                  ({deltaText(ms.incomeDeltaPct)} vs bulan lalu)
                </span>
              </p>
              <p className="rounded-tile bg-surface-2 p-3.5">
                Pengeluaran <Money value={ms.expense} className="font-semibold" />{" "}
                <span className={ms.expenseDeltaPct <= 0 ? "text-positive" : "text-negative"}>
                  ({deltaText(ms.expenseDeltaPct)} vs bulan lalu)
                </span>
              </p>
              <p className="rounded-tile bg-surface-2 p-3.5">
                Bersih <Money value={ms.net} showPlus className="font-semibold" /> · rasio
                tabungan {ms.savingsRatio.toFixed(1).replace(".", ",")}%
              </p>
              <p className="rounded-tile bg-surface-2 p-3.5">
                {ms.largestCategory ? (
                  <>
                    Terbesar: <strong>{ms.largestCategory.name}</strong>{" "}
                    <Money value={ms.largestCategory.value} className="font-semibold" /> (
                    {formatPercentID(ms.largestCategory.pct)} pengeluaran; bulan lalu{" "}
                    <Money value={ms.largestCategory.prevValue} />)
                  </>
                ) : (
                  "Belum ada pengeluaran pada periode ini."
                )}
              </p>
            </div>
          </section>
        )}

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">
            Tren Pemasukan vs Pengeluaran ({months} Bulan)
          </h2>
          {loading && !data ? (
            <div className="h-64 w-full animate-pulse rounded-tile bg-surface-2" aria-label="Memuat grafik tren" />
          ) : (
            <>
              <div className="h-64 w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, yMax]} tickFormatter={(v: number) => (privacyMode ? "•••" : formatCompactIDR(v))} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={72} />
                    <RechartsTooltip
                      formatter={(v: number, name: string) => [
                        privacyMode ? "••••••" : `Rp ${Math.round(v).toLocaleString("id-ID")}`,
                        name,
                      ]}
                    />
                    <Legend />
                    <Bar dataKey="income" name="Pemasukan" fill="#1E9E5A" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="expense" name="Pengeluaran" fill="#E2541B" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {allZero && (
                <p className="mt-3 rounded-tile bg-surface-2 p-4 text-center text-sm text-text-2">
                  Belum ada pemasukan maupun pengeluaran pada {months} bulan terakhir,
                  jadi grafik masih kosong.
                </p>
              )}
              {/* Tabel arus kas bulanan + rasio tabungan */}
              <div className="mt-5 max-w-full overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-caption text-text-2">
                      <th className="py-2 pr-3">Periode</th>
                      <th className="py-2 pr-3">Pemasukan</th>
                      <th className="py-2 pr-3">Pengeluaran</th>
                      <th className="py-2 pr-3">Bersih</th>
                      <th className="py-2">Rasio Tabungan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthly.map((m) => (
                      <tr key={m.key} className="border-b border-line/60">
                        <td className="py-2 pr-3 font-medium">{m.fullLabel}</td>
                        <td className="py-2 pr-3"><Money value={m.income} /></td>
                        <td className="py-2 pr-3"><Money value={m.expense} /></td>
                        <td className="py-2 pr-3"><Money value={m.net} showPlus /></td>
                        <td className="py-2 tabular">{m.savingsRatio.toFixed(1).replace(".", ",")}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <div className="space-y-6 lg:col-span-5">
          <BreakdownSection
            title="Pengeluaran per Kategori"
            items={data?.expenseBreakdown ?? []}
            emptyText="Belum ada data pengeluaran pada periode ini."
          />
          <BreakdownSection
            title="Pemasukan per Kategori"
            items={data?.incomeBreakdown ?? []}
            emptyText="Belum ada data pemasukan pada periode ini."
          />
        </div>

        {/* Per dompet / tag / merchant */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Arus Kas per Dompet</h2>
          {!data || data.byWallet.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
              Belum ada arus kas per dompet pada periode ini.
            </p>
          ) : (
            <ul className="space-y-3 text-sm">
              {data.byWallet.map((w) => (
                <li key={w.id} className="rounded-tile bg-surface-2 p-3.5">
                  <p className="flex items-center justify-between font-medium">
                    {w.name}
                    <Money value={w.net} showPlus className="font-semibold" />
                  </p>
                  <p className="mt-1 text-caption text-text-2">
                    Masuk <Money value={w.income} /> · Keluar <Money value={w.expense} /> ·
                    Saldo kini <Money value={w.balance} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Arus Kas per Tag</h2>
          {!data || data.byTag.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
              Belum ada transaksi bertag pada periode ini. Tambahkan tag saat
              mencatat transaksi untuk melihat ringkasannya di sini.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.byTag.map((t) => (
                <li key={t.name} className="flex items-center justify-between gap-2 rounded-tile bg-surface-2 px-3.5 py-2.5">
                  <span className="font-medium">#{t.name}</span>
                  <span className="text-caption text-text-2">
                    Masuk <Money value={t.income} /> · Keluar <Money value={t.expense} />
                  </span>
                  <Money value={t.net} showPlus className="font-semibold" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Merchant Terbesar</h2>
          {!data || data.byMerchant.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
              Belum ada merchant tercatat pada periode ini.
            </p>
          ) : (
            <ol className="space-y-2 text-sm">
              {data.byMerchant.slice(0, 10).map((m, i) => (
                <li key={m.name} className="flex items-center justify-between gap-2 rounded-tile bg-surface-2 px-3.5 py-2.5">
                  <span className="min-w-0 truncate font-medium">
                    {i + 1}. {m.name}{" "}
                    <span className="text-caption text-text-2">({m.count}x)</span>
                  </span>
                  <Money value={m.expense} className="shrink-0 font-semibold" />
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
