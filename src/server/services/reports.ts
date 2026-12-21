import { eq } from "drizzle-orm";
import { db, sqlClient } from "@/db";
import { categories } from "@/db/schema";
import { NOT_ADJUSTMENT_SQL } from "./ownership";
import {
  getWalletsWithBalances,
  getUserPeriodSettings,
  getSplitsMap,
  categoryContributions,
  rollupCategoryTotals,
} from "./finance";
import {
  listPeriodRanges,
  periodIndexForInstant,
  periodRange,
  shiftPeriodKey,
  type PeriodRange,
} from "@/lib/period";
import { formatShortMonthID, formatMonthYearID } from "@/lib/format";

export type ReportOptions = {
  /** Jumlah periode tren (default 6). */
  months?: number;
  /** Periode fokus "YYYY-MM-01" (default periode berjalan). */
  period?: string;
  /** Rentang tanggal eksplisit (ISO) — mengalahkan period untuk ringkasan. */
  from?: string;
  to?: string;
};

type TxnRow = {
  id: string;
  type: string;
  amount: string;
  occurredAt: string;
  categoryId: string | null;
  walletId: string;
  merchant: string | null;
  tags: string[] | null;
};

async function loadTxns(userId: string, start: Date, end: Date): Promise<TxnRow[]> {
  return (await sqlClient.query(
    `SELECT t.id, t.type, t.amount, t.occurred_at AS "occurredAt",
            t.category_id AS "categoryId", t.wallet_id AS "walletId",
            t.merchant, t.tags
     FROM duitku.transactions t
     WHERE t.user_id = $1::uuid
       AND t.deleted_at IS NULL
       AND t.occurred_at >= $2::timestamptz
       AND t.occurred_at < $3::timestamptz
       ${NOT_ADJUSTMENT_SQL}
     ORDER BY t.occurred_at ASC`,
    [userId, start.toISOString(), end.toISOString()]
  )) as unknown as TxnRow[];
}

function breakdownFrom(
  totals: Map<string, number>,
  total: number,
  meta: (id: string) => { name: string; icon: string; color: string }
) {
  return Array.from(totals.entries())
    .map(([id, value]) => ({
      id,
      ...meta(id),
      value,
      pct: total > 0 ? (value / total) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Laporan lengkap FR-L1..L5: tren bulanan + arus kas + rasio tabungan,
 * donat kategori pengeluaran & pemasukan (per split), per dompet/tag/
 * merchant, dan ringkasan periode fokus dibanding periode sebelumnya.
 * Periode menghormati monthStartDay + timezone pengguna.
 */
export async function computeReport(userId: string, opts: ReportOptions = {}) {
  const months = Math.min(24, Math.max(1, opts.months ?? 6));
  const settings = await getUserPeriodSettings(userId);
  const now = new Date();

  // Rentang tren berakhir pada periode fokus (atau periode berjalan).
  let ranges: PeriodRange[];
  if (opts.period) {
    ranges = [];
    for (let i = months - 1; i >= 0; i--) {
      ranges.push(periodRange(shiftPeriodKey(opts.period, -i), settings));
    }
  } else {
    ranges = listPeriodRanges(months, settings, now);
  }
  const focusRange = ranges[ranges.length - 1];
  const prevRange = periodRange(shiftPeriodKey(focusRange.period, -1), settings);

  // Jendela ringkasan: rentang eksplisit bila diberikan, selain itu
  // periode fokus. Tren selalu memakai ranges.
  const focusStart = opts.from ? new Date(opts.from) : focusRange.start;
  const focusEnd = opts.to ? new Date(opts.to) : focusRange.end;
  const loadStart = new Date(
    Math.min(ranges[0].start.getTime(), prevRange.start.getTime(), focusStart.getTime())
  );
  const loadEnd = new Date(Math.max(focusRange.end.getTime(), focusEnd.getTime()));

  const [txns, cats, walletsList] = await Promise.all([
    loadTxns(userId, loadStart, loadEnd),
    db.select().from(categories).where(eq(categories.userId, userId)),
    getWalletsWithBalances(userId, true),
  ]);
  const splitsMap = await getSplitsMap(userId, txns.map((t) => t.id));
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const walletMap = new Map(walletsList.map((w) => [w.id, w]));
  const parentById = new Map(cats.map((c) => [c.id, c.parentId]));

  const monthly = ranges.map((r) => {
    const [y, m] = r.period.split("-").map(Number);
    return {
      key: r.period.slice(0, 7),
      period: r.period,
      label: formatShortMonthID(m - 1),
      fullLabel: formatMonthYearID(y, m - 1),
      income: 0,
      expense: 0,
      net: 0,
      savingsRatio: 0,
    };
  });

  // Agregat jendela fokus.
  let focusIncome = 0;
  let focusExpense = 0;
  let prevIncome = 0;
  let prevExpense = 0;
  const expenseByCat = new Map<string, number>();
  const incomeByCat = new Map<string, number>();
  const prevExpenseByCat = new Map<string, number>();
  const byWallet = new Map<string, { income: number; expense: number }>();
  const byTag = new Map<string, { income: number; expense: number }>();
  const byMerchant = new Map<string, { income: number; expense: number; count: number }>();

  for (const t of txns) {
    const dt = new Date(t.occurredAt);
    const amt = Number(t.amount);
    const idx = periodIndexForInstant(dt, ranges);
    if (idx >= 0) {
      if (t.type === "income") monthly[idx].income += amt;
      if (t.type === "expense") monthly[idx].expense += amt;
    }
    const contributions = categoryContributions(
      { id: t.id, categoryId: t.categoryId, amount: amt },
      splitsMap
    );

    if (dt >= prevRange.start && dt < prevRange.end && !opts.from) {
      if (t.type === "income") prevIncome += amt;
      if (t.type === "expense") {
        prevExpense += amt;
        for (const c of contributions) {
          prevExpenseByCat.set(c.categoryId, (prevExpenseByCat.get(c.categoryId) ?? 0) + c.amount);
        }
      }
    }

    if (dt < focusStart || dt >= focusEnd) continue;
    if (t.type === "income") {
      focusIncome += amt;
      for (const c of contributions) {
        incomeByCat.set(c.categoryId, (incomeByCat.get(c.categoryId) ?? 0) + c.amount);
      }
    } else if (t.type === "expense") {
      focusExpense += amt;
      for (const c of contributions) {
        expenseByCat.set(c.categoryId, (expenseByCat.get(c.categoryId) ?? 0) + c.amount);
      }
    } else {
      continue;
    }
    const w = byWallet.get(t.walletId) ?? { income: 0, expense: 0 };
    if (t.type === "income") w.income += amt;
    else w.expense += amt;
    byWallet.set(t.walletId, w);

    for (const tag of t.tags ?? []) {
      const key = tag.trim();
      if (!key) continue;
      const tg = byTag.get(key) ?? { income: 0, expense: 0 };
      if (t.type === "income") tg.income += amt;
      else tg.expense += amt;
      byTag.set(key, tg);
    }
    const merchant = (t.merchant ?? "").trim();
    if (merchant) {
      const mc = byMerchant.get(merchant) ?? { income: 0, expense: 0, count: 0 };
      if (t.type === "income") mc.income += amt;
      else mc.expense += amt;
      mc.count += 1;
      byMerchant.set(merchant, mc);
    }
  }

  for (const m of monthly) {
    m.net = m.income - m.expense;
    m.savingsRatio = m.income > 0 ? ((m.income - m.expense) / m.income) * 100 : 0;
  }
  const trendIncome = monthly.reduce((s, m) => s + m.income, 0);
  const trendExpense = monthly.reduce((s, m) => s + m.expense, 0);

  const rollupDropChildren = (totals: Map<string, number>) => {
    const rolled = rollupCategoryTotals(totals, parentById);
    for (const [catId] of [...rolled]) {
      if (parentById.get(catId)) rolled.delete(catId);
    }
    return rolled;
  };
  const catMeta = (fallbackColor: string) => (id: string) => {
    const c = catMap.get(id);
    return {
      name: c?.name ?? "Lainnya",
      icon: c?.icon ?? "Tag",
      color: c?.color ?? fallbackColor,
    };
  };

  const expenseBreakdown = breakdownFrom(
    rollupDropChildren(expenseByCat),
    focusExpense,
    catMeta("#E2541B")
  );
  const incomeBreakdown = breakdownFrom(
    rollupDropChildren(incomeByCat),
    focusIncome,
    catMeta("#1E9E5A")
  );
  const prevExpenseRolled = rollupDropChildren(prevExpenseByCat);

  const [fy, fm] = focusRange.period.split("-").map(Number);
  const largestCategory = expenseBreakdown[0] ?? null;
  const pctChange = (cur: number, prev: number) =>
    prev > 0 ? ((cur - prev) / prev) * 100 : cur > 0 ? 100 : 0;

  return {
    rangeMonths: months,
    period: focusRange.period,
    periodLabel: opts.from
      ? "Rentang pilihan"
      : formatMonthYearID(fy, fm - 1),
    periodStart: focusStart.toISOString(),
    periodEnd: focusEnd.toISOString(),
    monthStartDay: settings.monthStartDay,
    timezone: settings.timezone,
    summary: {
      // Ringkasan jendela fokus (periode terpilih / rentang).
      totalIncome: focusIncome,
      totalExpense: focusExpense,
      netCashflow: focusIncome - focusExpense,
      savingsRatio:
        focusIncome > 0 ? ((focusIncome - focusExpense) / focusIncome) * 100 : 0,
      // Rata-rata tren (kompatibilitas tampilan lama).
      avgSavingsRatio:
        trendIncome > 0 ? ((trendIncome - trendExpense) / trendIncome) * 100 : 0,
      trendIncome,
      trendExpense,
    },
    monthly,
    expenseBreakdown,
    incomeBreakdown,
    byWallet: Array.from(byWallet.entries())
      .map(([id, v]) => ({
        id,
        name: walletMap.get(id)?.name ?? "Dompet",
        type: walletMap.get(id)?.type ?? "other",
        balance: walletMap.get(id)?.balance ?? 0,
        income: v.income,
        expense: v.expense,
        net: v.income - v.expense,
      }))
      .sort((a, b) => b.expense + b.income - (a.expense + a.income)),
    byTag: Array.from(byTag.entries())
      .map(([name, v]) => ({ name, ...v, net: v.income - v.expense }))
      .sort((a, b) => b.expense + b.income - (a.expense + a.income)),
    byMerchant: Array.from(byMerchant.entries())
      .map(([name, v]) => ({ name, ...v, net: v.income - v.expense }))
      .sort((a, b) => b.expense - a.expense)
      .slice(0, 20),
    // Ringkasan akhir bulan (FR-L5).
    monthSummary: {
      period: focusRange.period,
      label: formatMonthYearID(fy, fm - 1),
      income: focusIncome,
      expense: focusExpense,
      net: focusIncome - focusExpense,
      savingsRatio:
        focusIncome > 0 ? ((focusIncome - focusExpense) / focusIncome) * 100 : 0,
      largestCategory: largestCategory
        ? {
            name: largestCategory.name,
            value: largestCategory.value,
            pct: largestCategory.pct,
            prevValue: prevExpenseRolled.get(largestCategory.id) ?? 0,
          }
        : null,
      previous: {
        period: prevRange.period,
        income: prevIncome,
        expense: prevExpense,
        net: prevIncome - prevExpense,
      },
      incomeDeltaPct: pctChange(focusIncome, prevIncome),
      expenseDeltaPct: pctChange(focusExpense, prevExpense),
    },
    wallets: walletsList.filter((w) => !w.archivedAt),
  };
}
