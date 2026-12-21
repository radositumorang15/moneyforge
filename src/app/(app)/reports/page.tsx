"use client";

import { useEffect, useState, useCallback } from "react";
import { Download } from "lucide-react";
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
import { formatCompactIDR, formatPercentID } from "@/lib/format";

type ReportData = {
  rangeMonths: number;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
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
  expenseBreakdown: {
    id: string;
    name: string;
    color: string;
    value: number;
    pct: number;
  }[];
  wallets: { id: string; name: string; type: string; balance: number }[];
};

export default function ReportsPage() {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/reports?months=${months}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData(await res.json());
    } catch {
      setLoadError("Gagal memuat laporan. Periksa koneksi lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [months]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  const monthly = data?.monthly ?? [];
  const maxMonthly = monthly.reduce(
    (m, row) => Math.max(m, row.income, row.expense),
    0
  );
  // Domain tidak boleh [0, 0] saat semua nol — beri batas atas minimum
  // agar sumbu & grid tetap tampil.
  const yMax = Math.max(maxMonthly, 100_000);
  const allZero = monthly.length > 0 && maxMonthly === 0;

  return (
    <div className="space-y-0 md:space-y-6">
      {/* Hero */}
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              Laporan Keuangan
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              Arus kas bulanan, rasio tabungan, dan distribusi pengeluaran
            </p>
          </div>
          <div className="flex items-center gap-2">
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
            <a
              href="/api/export?format=csv"
              className="glass flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white"
            >
              <Download className="size-3.5" />
              CSV
            </a>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Total Pemasukan</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.totalIncome ?? 0} className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Total Pengeluaran</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.totalExpense ?? 0} className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Arus Kas Bersih</p>
            {loading && !data ? <div className="mt-1 h-6 w-24 animate-pulse rounded bg-white/20" /> : <Money value={s?.netCashflow ?? 0} showPlus className="mt-1 block text-lg" />}
          </div>
          <div className="glass rounded-tile p-3.5">
            <p className="text-caption text-white/75">Rasio Tabungan</p>
            <p className="mt-1 text-lg font-semibold tabular">
              {s ? `${s.avgSavingsRatio.toFixed(1).replace(".", ",")}%` : "0%"}
            </p>
          </div>
        </div>
      </section>

      {/* Content */}
      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        {/* Cashflow Trend Bar Chart */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">
            Tren Pemasukan vs Pengeluaran ({months} Bulan)
          </h2>
          {loadError ? (
            <div className="rounded-tile bg-negative/10 p-6 text-center text-sm text-negative" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={load}
                className="mt-3 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
              >
                Coba lagi
              </button>
            </div>
          ) : loading && !data ? (
            <div className="h-64 w-full animate-pulse rounded-tile bg-surface-2" aria-label="Memuat grafik tren" />
          ) : (
            <>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis
                      domain={[0, yMax]}
                      tickFormatter={(v: number) => formatCompactIDR(v)}
                      tick={{ fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={72}
                    />
                    <RechartsTooltip
                      formatter={(v: number, name: string) => [
                        `Rp ${Math.round(v).toLocaleString("id-ID")}`,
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
                  jadi grafik masih kosong. Catat transaksi pertamamu untuk melihat tren
                  arus kas di sini.
                </p>
              )}
            </>
          )}
        </section>

        {/* Expense Breakdown Donut */}
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-5 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Pengeluaran per Kategori</h2>
          {loading && !data ? (
            <div className="h-52 w-full animate-pulse rounded-tile bg-surface-2" aria-label="Memuat pengeluaran per kategori" />
          ) : !data || data.expenseBreakdown.length === 0 ? (
            <p className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada data pengeluaran pada periode ini.
            </p>
          ) : (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.expenseBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {data.expenseBreakdown.map((item) => (
                        <Cell key={item.id} fill={item.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {data.expenseBreakdown.slice(0, 6).map((c) => (
                  <li key={c.id} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-caption text-text-2">
                        {formatPercentID(c.pct)}
                      </span>
                      <Money value={c.value} className="text-xs" />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
