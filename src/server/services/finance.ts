import { sqlClient, db } from "@/db";
import {
  transactions,
  budgets,
  categories,
  portfolios,
  assets,
  investmentTransactions,
  debts,
  users,
} from "@/db/schema";
import { isMissingSchemaError, normalizeNotificationPrefs } from "@/lib/auth";
import { createNotification } from "./notifications";
import { isPriceStale } from "@/lib/schedule-math";
import {
  budgetAlertThreshold,
  categoryContributionsPure,
  computePosition,
  rollupCategoryTotalsPure,
} from "@/lib/money-math";
import { NOT_ADJUSTMENT_SQL, ADJUSTMENT_CATEGORY_NAME, isSystemCategory, systemCategoryLabel } from "./ownership";
import { eq, and, isNull, desc, asc } from "drizzle-orm";
import { formatShortMonthID, formatMonthYearID } from "@/lib/format";
import {
  normalizePeriodSettings,
  periodForInstant,
  periodRange,
  listPeriodRanges,
  periodIndexForInstant,
  type PeriodSettings,
} from "@/lib/period";

export type WalletWithBalance = {
  id: string;
  type: "cash" | "bank" | "ewallet" | "credit_card" | "other";
  name: string;
  openingBalance: number;
  balance: number;
  includeInTotal: boolean;
  creditLimit: number | null;
  statementDay: number | null;
  dueDay: number | null;
  cardLast4: string | null;
  accountNumber: string | null;
  color: string | null;
  archivedAt: string | null;
};

/** Pengaturan periode pengguna (awal bulan 1-28 + timezone). */
export async function getUserPeriodSettings(userId: string): Promise<PeriodSettings> {
  const [row] = await db
    .select({ monthStartDay: users.monthStartDay, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return normalizePeriodSettings(row?.monthStartDay, row?.timezone);
}

export type BudgetRow = {
  id: string;
  categoryId: string | null;
  period: string;
  amount: string;
  rollover: boolean;
  rolloverAmount: string;
};

/** Ambil anggaran; toleran pra-migrasi kolom rollover_amount. */
export async function selectBudgets(
  userId: string,
  period?: string
): Promise<BudgetRow[]> {
  const where = period
    ? and(eq(budgets.userId, userId), eq(budgets.period, period))
    : eq(budgets.userId, userId);
  try {
    return await db.select().from(budgets).where(where);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: budgets.id,
        categoryId: budgets.categoryId,
        period: budgets.period,
        amount: budgets.amount,
        rollover: budgets.rollover,
      })
      .from(budgets)
      .where(where);
    return rows.map((r) => ({ ...r, rolloverAmount: "0" }));
  }
}

/**
 * Total pengeluaran per kategori dengan rollup subkategori: pengeluaran
 * subkategori ikut dihitung ke kategori induknya (satu tingkat).
 */
export function rollupCategoryTotals(
  totals: Map<string, number>,
  parentById: Map<string, string | null>
): Map<string, number> {
  return rollupCategoryTotalsPure(totals, parentById);
}

export type SplitRow = {
  id: string;
  transactionId: string;
  categoryId: string;
  amount: number;
  note: string | null;
};

/**
 * Ambil split untuk sekumpulan transaksi (atau semua milik pengguna bila
 * ids kosong). Toleran pra-migrasi: tabel belum ada -> peta kosong,
 * agregat berperilaku seperti sebelum split ada.
 */
export async function getSplitsMap(
  userId: string,
  transactionIds?: string[]
): Promise<Map<string, SplitRow[]>> {
  const map = new Map<string, SplitRow[]>();
  if (transactionIds && transactionIds.length === 0) return map;
  try {
    const rows = (await sqlClient.query(
      `SELECT id, transaction_id AS "transactionId", category_id AS "categoryId",
              amount, note
       FROM duitku.transaction_splits
       WHERE user_id = $1::uuid
         ${transactionIds ? "AND transaction_id = ANY($2::uuid[])" : ""}
       ORDER BY created_at ASC`,
      transactionIds ? [userId, transactionIds] : [userId]
    )) as unknown as Record<string, unknown>[];
    for (const r of rows) {
      const split: SplitRow = {
        id: String(r.id),
        transactionId: String(r.transactionId),
        categoryId: String(r.categoryId),
        amount: Number(r.amount),
        note: r.note ? String(r.note) : null,
      };
      const list = map.get(split.transactionId) ?? [];
      list.push(split);
      map.set(split.transactionId, list);
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
  return map;
}

/**
 * Baris (kategori, nominal) untuk agregat per kategori: transaksi
 * bersplit menyumbang per split, transaksi biasa menyumbang kategori
 * induknya. Total income/expense TIDAK dihitung dari sini (tetap dari
 * transaksi induk) agar tidak dobel.
 */
export function categoryContributions(
  txn: { id?: string; categoryId: string | null; amount: number },
  splitsMap: Map<string, SplitRow[]>
): { categoryId: string; amount: number }[] {
  return categoryContributionsPure(txn, splitsMap);
}

export async function getWalletsWithBalances(
  userId: string,
  includeArchived = false
): Promise<WalletWithBalance[]> {
  const rows = await sqlClient`
    SELECT
      w.id,
      w.type,
      w.name,
      w.opening_balance,
      COALESCE(wb.balance, w.opening_balance) AS balance,
      w.include_in_total,
      w.credit_limit,
      w.statement_day,
      w.due_day,
      w.card_last4,
      to_jsonb(w)->>'account_number' AS account_number,
      w.color,
      w.archived_at
    FROM duitku.wallets w
    LEFT JOIN duitku.wallet_balances wb ON wb.wallet_id = w.id
    WHERE w.user_id = ${userId}::uuid
      ${includeArchived ? sqlClient`` : sqlClient`AND w.archived_at IS NULL`}
    ORDER BY w.created_at ASC
  `;

  return rows.map((r) => ({
    id: String(r.id),
    type: r.type as WalletWithBalance["type"],
    name: String(r.name),
    openingBalance: Number(r.opening_balance ?? 0),
    balance: Number(r.balance ?? 0),
    includeInTotal: Boolean(r.include_in_total),
    creditLimit: r.credit_limit != null ? Number(r.credit_limit) : null,
    statementDay: r.statement_day != null ? Number(r.statement_day) : null,
    dueDay: r.due_day != null ? Number(r.due_day) : null,
    cardLast4: r.card_last4 ? String(r.card_last4) : null,
    accountNumber: r.account_number ? String(r.account_number) : null,
    color: r.color ? String(r.color) : null,
    archivedAt: r.archived_at ? String(r.archived_at) : null,
  }));
}

export type AssetPosition = {
  assetId: string;
  portfolioId: string;
  portfolioName: string;
  type: string;
  symbol: string;
  name: string;
  currency: string;
  /** Mata uang utama pengguna; avgCost/totalCost/marketValue dalam mata uang ini. */
  baseCurrency: string;
  units: number;
  /** Harga rata-rata per unit dalam mata uang utama (sudah termasuk kurs beli). */
  avgCost: number;
  totalCost: number;
  /** Harga kini per unit dalam mata uang aset. */
  lastPrice: number;
  /** Kurs mata uang aset -> mata uang utama saat harga kini dicatat. */
  lastFxRate: number;
  /** Harga kini per unit dalam mata uang utama (lastPrice x lastFxRate). */
  lastPriceBase: number;
  lastPriceAt: string | null;
  /** Sumber harga aset: manual/auto/coingecko/broker/exchange. */
  priceSource: string;
  /** Harga usang (FR-N1): belum dicatat atau lebih tua dari 7 hari. */
  priceStale: boolean;
  marketValue: number;
  unrealizedPL: number;
  unrealizedPLPct: number;
  realizedPL: number;
  dividends: number;
};

async function selectUserAssets(userId: string) {
  try {
    return await db
      .select()
      .from(assets)
      .where(eq(assets.userId, userId))
      .orderBy(asc(assets.symbol));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    // Pra-migrasi: kolom last_fx_rate belum ada, anggap kurs 1.
    const rows = await db
      .select({
        id: assets.id, userId: assets.userId, type: assets.type,
        symbol: assets.symbol, name: assets.name, currency: assets.currency,
        priceSource: assets.priceSource, lastPrice: assets.lastPrice,
        lastPriceAt: assets.lastPriceAt, createdAt: assets.createdAt,
      })
      .from(assets)
      .where(eq(assets.userId, userId))
      .orderBy(asc(assets.symbol));
    return rows.map((r) => ({ ...r, lastFxRate: "1" }));
  }
}

/** Transaksi investasi; toleran pra-migrasi kolom wallet_transaction_id. */
async function selectInvestmentTxns(userId: string) {
  const where = and(
    eq(investmentTransactions.userId, userId),
    isNull(investmentTransactions.deletedAt)
  );
  const order = asc(investmentTransactions.executedAt);
  try {
    return await db.select().from(investmentTransactions).where(where).orderBy(order);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: investmentTransactions.id,
        userId: investmentTransactions.userId,
        portfolioId: investmentTransactions.portfolioId,
        assetId: investmentTransactions.assetId,
        kind: investmentTransactions.kind,
        quantity: investmentTransactions.quantity,
        price: investmentTransactions.price,
        fee: investmentTransactions.fee,
        tax: investmentTransactions.tax,
        fxRate: investmentTransactions.fxRate,
        sourceWalletId: investmentTransactions.sourceWalletId,
        executedAt: investmentTransactions.executedAt,
        note: investmentTransactions.note,
        deletedAt: investmentTransactions.deletedAt,
        createdAt: investmentTransactions.createdAt,
      })
      .from(investmentTransactions)
      .where(where)
      .orderBy(order);
    return rows.map((r) => ({ ...r, walletTransactionId: null as string | null }));
  }
}

export async function getInvestmentPositions(userId: string) {
  const [userPortfolios, userAssets, txns, userRow] = await Promise.all([
    db.select().from(portfolios).where(eq(portfolios.userId, userId)).orderBy(asc(portfolios.createdAt)),
    selectUserAssets(userId),
    selectInvestmentTxns(userId),
    db
      .select({ currency: users.currency })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  ]);
  const baseCurrency = (userRow[0]?.currency ?? "IDR").trim() || "IDR";

  const portfolioMap = new Map(userPortfolios.map((p) => [p.id, p]));
  const assetMap = new Map(userAssets.map((a) => [a.id, a]));

  // Key: portfolioId::assetId
  const stateMap = new Map<
    string,
    {
      portfolioId: string;
      assetId: string;
      units: number;
      avgCost: number;
      realizedPL: number;
      dividends: number;
    }
  >();

  const txnsByPosition = new Map<string, typeof txns>();
  for (const t of txns) {
    const key = `${t.portfolioId}::${t.assetId}`;
    const list = txnsByPosition.get(key) ?? [];
    list.push(t);
    txnsByPosition.set(key, list);
  }
  for (const [key, list] of txnsByPosition) {
    const [portfolioId, assetId] = key.split("::");
    const state = computePosition(
      list.map((t) => ({
        kind: t.kind,
        quantity: Number(t.quantity),
        price: Number(t.price),
        fee: Number(t.fee),
        tax: Number(t.tax),
        fxRate: Number(t.fxRate || 1),
      }))
    );
    stateMap.set(key, { portfolioId, assetId, ...state });
  }

  const positions: AssetPosition[] = [];
  for (const st of stateMap.values()) {
    const asset = assetMap.get(st.assetId);
    const portfolio = portfolioMap.get(st.portfolioId);
    if (!asset || !portfolio) continue;
    const assetCurrency = asset.currency.trim();
    // Harga kini dalam mata uang aset; bila belum pernah dicatat, pakai
    // harga rata-rata (mata uang utama) dengan kurs 1 agar P/L nol.
    const hasLastPrice = asset.lastPrice != null;
    const lastPrice = hasLastPrice ? Number(asset.lastPrice) : st.avgCost;
    const lastFxRate =
      hasLastPrice && assetCurrency !== baseCurrency
        ? Number(asset.lastFxRate || 1)
        : 1;
    const lastPriceBase = lastPrice * lastFxRate;
    const totalCost = st.units * st.avgCost;
    const marketValue = st.units * lastPriceBase;
    const unrealizedPL = marketValue - totalCost;
    const unrealizedPLPct = totalCost > 0 ? (unrealizedPL / totalCost) * 100 : 0;

    positions.push({
      assetId: asset.id,
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      type: asset.type,
      symbol: asset.symbol,
      name: asset.name,
      currency: assetCurrency,
      baseCurrency,
      units: st.units,
      avgCost: st.avgCost,
      totalCost,
      lastPrice,
      lastFxRate,
      lastPriceBase,
      lastPriceAt: asset.lastPriceAt ? asset.lastPriceAt.toISOString() : null,
      priceSource: asset.priceSource,
      priceStale: isPriceStale(asset.lastPriceAt, new Date()),
      marketValue,
      unrealizedPL,
      unrealizedPLPct,
      realizedPL: st.realizedPL,
      dividends: st.dividends,
    });
  }

  const totalCost = positions.reduce((s, p) => s + p.totalCost, 0);
  const totalMarketValue = positions.reduce((s, p) => s + p.marketValue, 0);
  const totalUnrealizedPL = totalMarketValue - totalCost;
  const totalUnrealizedPLPct = totalCost > 0 ? (totalUnrealizedPL / totalCost) * 100 : 0;
  const totalRealizedPL = positions.reduce((s, p) => s + p.realizedPL, 0);
  const totalDividends = positions.reduce((s, p) => s + p.dividends, 0);

  // FR-I8: grafik nilai portofolio vs modal dari waktu ke waktu.
  // Dihitung jujur dari transaksi + riwayat harga: pada tiap tanggal,
  // unit & avg cost hasil replay transaksi s.d. tanggal itu, harga =
  // riwayat harga terakhir s.d. tanggal itu. Bila riwayat harga belum
  // ada untuk suatu aset, dipakai avg cost (nilai = modal, P/L nol)
  // dan titik ditandai estimated agar UI bisa menjelaskannya.
  const priceRows = (await sqlClient.query(
    `SELECT ph.asset_id AS "assetId", ph.price_date AS "priceDate",
            ph.close_price AS "closePrice",
            COALESCE(to_jsonb(ph)->>'fx_rate', '1') AS "fxRate"
     FROM duitku.price_history ph
     JOIN duitku.assets a ON a.id = ph.asset_id
     WHERE a.user_id = $1::uuid
     ORDER BY ph.price_date ASC`,
    [userId]
  ).catch((err) => {
    if (isMissingSchemaError(err)) return [];
    throw err;
  })) as unknown as Record<string, unknown>[];
  const pricesByAsset = new Map<string, { date: string; price: number; fx: number }[]>();
  for (const r of priceRows) {
    const list = pricesByAsset.get(String(r.assetId)) ?? [];
    list.push({
      date: String(r.priceDate).slice(0, 10),
      price: Number(r.closePrice),
      fx: Number(r.fxRate || 1),
    });
    pricesByAsset.set(String(r.assetId), list);
  }
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const seriesDates = new Set<string>();
  for (const t of txns) seriesDates.add(dayKey(t.executedAt));
  for (const list of pricesByAsset.values()) {
    for (const pr of list) seriesDates.add(pr.date);
  }
  if (txns.length > 0) seriesDates.add(dayKey(new Date()));
  let sortedDates = [...seriesDates].sort();
  // Batasi titik grafik (ambil merata, titik terakhir selalu ikut).
  if (sortedDates.length > 180) {
    const step = Math.ceil(sortedDates.length / 180);
    const sampled = sortedDates.filter((_, i) => i % step === 0);
    if (sampled[sampled.length - 1] !== sortedDates[sortedDates.length - 1]) {
      sampled.push(sortedDates[sortedDates.length - 1]);
    }
    sortedDates = sampled;
  }
  const valueSeries: {
    date: string;
    marketValue: number;
    totalCost: number;
    estimated: boolean;
  }[] = [];
  {
    const replay = new Map<string, { assetId: string; units: number; avgCost: number }>();
    let txnIdx = 0;
    const priceIdx = new Map<string, number>();
    for (const date of sortedDates) {
      while (txnIdx < txns.length && dayKey(txns[txnIdx].executedAt) <= date) {
        const t = txns[txnIdx++];
        const key = `${t.portfolioId}::${t.assetId}`;
        const cur = replay.get(key) ?? { assetId: t.assetId, units: 0, avgCost: 0 };
        const qty = Number(t.quantity);
        const price = Number(t.price);
        const fee = Number(t.fee);
        const tax = Number(t.tax);
        const fx = Number(t.fxRate || 1);
        if (t.kind === "buy") {
          const totalBuy = qty * price * fx + fee + tax;
          const newUnits = cur.units + qty;
          cur.avgCost = newUnits > 0 ? (cur.units * cur.avgCost + totalBuy) / newUnits : 0;
          cur.units = newUnits;
        } else if (t.kind === "sell") {
          const sellQty = Math.min(qty, Math.max(0, cur.units));
          cur.units = Math.max(0, cur.units - sellQty);
          if (cur.units === 0) cur.avgCost = 0;
        } else if (t.kind === "split") {
          if (qty > 0 && cur.units > 0) {
            cur.units *= qty;
            cur.avgCost /= qty;
          }
        }
        replay.set(key, cur);
      }
      let marketValue = 0;
      let totalCost = 0;
      let estimated = false;
      for (const st of replay.values()) {
        if (st.units <= 0) continue;
        totalCost += st.units * st.avgCost;
        const history = pricesByAsset.get(st.assetId) ?? [];
        let idx = priceIdx.get(st.assetId) ?? -1;
        while (idx + 1 < history.length && history[idx + 1].date <= date) idx++;
        priceIdx.set(st.assetId, idx);
        const asset = assetMap.get(st.assetId);
        const isForeign = asset && asset.currency.trim() !== baseCurrency;
        if (idx >= 0) {
          const fx = isForeign ? history[idx].fx : 1;
          marketValue += st.units * history[idx].price * fx;
        } else if (
          date === dayKey(new Date()) &&
          asset?.lastPrice != null
        ) {
          const fx = isForeign ? Number(asset.lastFxRate || 1) : 1;
          marketValue += st.units * Number(asset.lastPrice) * fx;
        } else {
          // Belum ada riwayat harga: nilai dianggap = modal.
          marketValue += st.units * st.avgCost;
          estimated = true;
        }
      }
      valueSeries.push({ date, marketValue, totalCost, estimated });
    }
  }

  // Alokasi per tipe / aset / portofolio (FR-I7).
  const allocOf = (keyOf: (p: AssetPosition) => { id: string; name: string }) => {
    const map = new Map<string, { id: string; name: string; value: number }>();
    for (const p of positions) {
      if (p.marketValue <= 0) continue;
      const k = keyOf(p);
      const cur = map.get(k.id) ?? { ...k, value: 0 };
      cur.value += p.marketValue;
      map.set(k.id, cur);
    }
    const total = [...map.values()].reduce((sum, v) => sum + v.value, 0);
    return [...map.values()]
      .map((v) => ({ ...v, pct: total > 0 ? (v.value / total) * 100 : 0 }))
      .sort((a, b) => b.value - a.value);
  };
  const typeLabel: Record<string, string> = {
    stock: "Saham", mutual_fund: "Reksa Dana", gold: "Emas", crypto: "Kripto",
    bond: "Obligasi", deposit: "Deposito", other: "Lainnya",
  };
  const allocations = {
    byType: allocOf((p) => ({ id: p.type, name: typeLabel[p.type] ?? p.type })),
    byAsset: allocOf((p) => ({ id: p.assetId, name: `${p.symbol} — ${p.name}` })),
    byPortfolio: allocOf((p) => ({ id: p.portfolioId, name: p.portfolioName })),
  };

  return {
    baseCurrency,
    valueSeries,
    allocations,
    portfolios: userPortfolios,
    assets: userAssets.map((a) => ({
      ...a,
      currency: a.currency.trim(),
      lastPrice: a.lastPrice != null ? Number(a.lastPrice) : null,
      lastFxRate: Number(a.lastFxRate || 1),
    })),
    positions,
    transactions: txns.slice().reverse().slice(0, 50).map((t) => ({
      ...t,
      quantity: Number(t.quantity),
      price: Number(t.price),
      fee: Number(t.fee),
      tax: Number(t.tax),
      fxRate: Number(t.fxRate),
      assetSymbol: assetMap.get(t.assetId)?.symbol ?? "-",
      assetName: assetMap.get(t.assetId)?.name ?? "-",
      assetCurrency: (assetMap.get(t.assetId)?.currency ?? baseCurrency).trim(),
      portfolioName: portfolioMap.get(t.portfolioId)?.name ?? "-",
    })),
    summary: {
      totalCost,
      totalMarketValue,
      totalUnrealizedPL,
      totalUnrealizedPLPct,
      totalRealizedPL,
      totalDividends,
    },
  };
}


export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

/**
 * Notifikasi terbaru + jumlah belum dibaca yang sebenarnya (COUNT,
 * bukan dari 10 baris terakhir). Toleran pra-migrasi kolom link.
 */
export async function selectNotifications(
  userId: string,
  limit = 20
): Promise<{ items: NotificationItem[]; unreadCount: number }> {
  const [countRows, rows] = await Promise.all([
    sqlClient.query(
      `SELECT count(*)::int AS c FROM duitku.notifications
       WHERE user_id = $1::uuid AND read_at IS NULL`,
      [userId]
    ) as unknown as Promise<{ c: number }[]>,
    sqlClient.query(
      `SELECT id, kind, title, body,
              to_jsonb(notifications)->>'link' AS link,
              read_at AS "readAt", created_at AS "createdAt"
       FROM duitku.notifications
       WHERE user_id = $1::uuid
       ORDER BY created_at DESC LIMIT $2::int`,
      [userId, limit]
    ) as unknown as Promise<Record<string, unknown>[]>,
  ]);
  return {
    unreadCount: Number(countRows[0]?.c ?? 0),
    items: rows.map((n) => ({
      id: String(n.id),
      kind: String(n.kind),
      title: String(n.title),
      body: String(n.body),
      link: n.link ? String(n.link) : null,
      readAt: n.readAt ? new Date(String(n.readAt)).toISOString() : null,
      createdAt: new Date(String(n.createdAt)).toISOString(),
    })),
  };
}

export async function getDashboardData(userId: string) {
  const now = new Date();
  // Periode mengikuti monthStartDay + timezone pengguna (Batch B).
  const settings = await getUserPeriodSettings(userId);
  const ranges = listPeriodRanges(6, settings, now);
  const curRange = ranges[ranges.length - 1];
  const prevRange = ranges[ranges.length - 2];

  const [walletsList, allRecentTxns, sixMonthTxns, userCategories, userBudgets, invData, userDebts, userNotifs] =
    await Promise.all([
      getWalletsWithBalances(userId),
      db
        .select({
          id: transactions.id,
          type: transactions.type,
          amount: transactions.amount,
          occurredAt: transactions.occurredAt,
          merchant: transactions.merchant,
          note: transactions.note,
          walletId: transactions.walletId,
          toWalletId: transactions.toWalletId,
          categoryId: transactions.categoryId,
          tags: transactions.tags,
        })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt)))
        .orderBy(desc(transactions.occurredAt))
        .limit(8),
      sqlClient.query(
        `SELECT t.id, t.type, t.amount, t.occurred_at AS "occurredAt",
                t.category_id AS "categoryId"
         FROM duitku.transactions t
         WHERE t.user_id = $1::uuid
           AND t.deleted_at IS NULL
           AND t.occurred_at >= $2::timestamptz
           AND t.occurred_at < $3::timestamptz
           ${NOT_ADJUSTMENT_SQL}`,
        [userId, ranges[0].start.toISOString(), curRange.end.toISOString()]
      ) as unknown as Promise<
        { id: string; type: string; amount: string; occurredAt: string; categoryId: string | null }[]
      >,
      db
        .select()
        .from(categories)
        .where(eq(categories.userId, userId))
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
      selectBudgets(userId, curRange.period),
      getInvestmentPositions(userId),
      db
        .select({
          direction: debts.direction,
          principal: debts.principal,
          paidAmount: debts.paidAmount,
        })
        .from(debts)
        .where(and(eq(debts.userId, userId), isNull(debts.settledAt))),
      selectNotifications(userId),
    ]);

  const catMap = new Map(userCategories.map((c) => [c.id, c]));
  const walletMap = new Map(walletsList.map((w) => [w.id, w]));

  const totalWalletBalance = walletsList
    .filter((w) => w.includeInTotal)
    .reduce((sum, w) => sum + w.balance, 0);

  const totalDebtRemaining = userDebts
    .filter((d) => d.direction === "debt")
    .reduce((s, d) => s + Math.max(0, Number(d.principal) - Number(d.paidAmount)), 0);

  const netWorth = totalWalletBalance + invData.summary.totalMarketValue - totalDebtRemaining;

  // Monthly aggregates for last 6 months
  const months: {
    key: string;
    label: string;
    fullLabel: string;
    income: number;
    expense: number;
  }[] = [];

  for (const r of ranges) {
    const [y, m] = r.period.split("-").map(Number);
    months.push({
      key: r.period.slice(0, 7),
      label: formatShortMonthID(m - 1),
      fullLabel: formatMonthYearID(y, m - 1),
      income: 0,
      expense: 0,
    });
  }

  // Category totals: current month vs previous month
  const curCatExpense = new Map<string, number>();
  const prevCatExpense = new Map<string, number>();
  const curCatIncome = new Map<string, number>();
  const prevCatIncome = new Map<string, number>();

  let curIncome = 0;
  let curExpense = 0;
  let prevIncome = 0;
  let prevExpense = 0;

  const dashboardSplits = await getSplitsMap(
    userId,
    sixMonthTxns.map((t) => t.id)
  );
  for (const t of sixMonthTxns) {
    const dt = new Date(t.occurredAt);
    const amt = Number(t.amount);
    const contributions = categoryContributions(
      { id: t.id, categoryId: t.categoryId, amount: amt },
      dashboardSplits
    );
    const idx = periodIndexForInstant(dt, ranges);
    const m = idx >= 0 ? months[idx] : undefined;
    if (m) {
      if (t.type === "income") m.income += amt;
      if (t.type === "expense") m.expense += amt;
    }

    if (dt >= curRange.start && dt < curRange.end) {
      if (t.type === "income") {
        curIncome += amt;
        for (const c of contributions) curCatIncome.set(c.categoryId, (curCatIncome.get(c.categoryId) ?? 0) + c.amount);
      } else if (t.type === "expense") {
        curExpense += amt;
        for (const c of contributions) curCatExpense.set(c.categoryId, (curCatExpense.get(c.categoryId) ?? 0) + c.amount);
      }
    } else if (dt >= prevRange.start && dt < prevRange.end) {
      if (t.type === "income") {
        prevIncome += amt;
        for (const c of contributions) prevCatIncome.set(c.categoryId, (prevCatIncome.get(c.categoryId) ?? 0) + c.amount);
      } else if (t.type === "expense") {
        prevExpense += amt;
        for (const c of contributions) prevCatExpense.set(c.categoryId, (prevCatExpense.get(c.categoryId) ?? 0) + c.amount);
      }
    }
  }

  const expenseDeltaPct =
    prevExpense > 0 ? ((curExpense - prevExpense) / prevExpense) * 100 : curExpense > 0 ? 100 : 0;
  const incomeDeltaPct =
    prevIncome > 0 ? ((curIncome - prevIncome) / prevIncome) * 100 : curIncome > 0 ? 100 : 0;

  // Build category tiles
  const buildCategoryTiles = (
    curMap: Map<string, number>,
    prevMap: Map<string, number>,
    type: "expense" | "income"
  ) => {
    const typedCats = userCategories.filter(
      (c) => c.type === type && c.archivedAt == null
    );
    return typedCats
      .map((c) => {
        const total = curMap.get(c.id) ?? 0;
        const prev = prevMap.get(c.id) ?? 0;
        const deltaPct = prev > 0 ? ((total - prev) / prev) * 100 : total > 0 ? 100 : 0;
        return {
          id: c.id,
          name: c.name,
          icon: c.icon,
          color: c.color,
          total,
          prevTotal: prev,
          deltaPct,
        };
      })
      .sort((a, b) => b.total - a.total);
  };

  const parentByIdTiles = new Map(userCategories.map((c) => [c.id, c.parentId]));
  const expenseCategories = buildCategoryTiles(
    rollupCategoryTotals(curCatExpense, parentByIdTiles),
    rollupCategoryTotals(prevCatExpense, parentByIdTiles),
    "expense"
  ).filter((t) => !parentByIdTiles.get(t.id));
  const incomeCategories = buildCategoryTiles(
    rollupCategoryTotals(curCatIncome, parentByIdTiles),
    rollupCategoryTotals(prevCatIncome, parentByIdTiles),
    "income"
  ).filter((t) => !parentByIdTiles.get(t.id));

  // Budget summary (subkategori di-rollup ke induk; batas efektif
  // termasuk sisa rollover yang dibawa dari periode sebelumnya)
  const parentById = new Map(userCategories.map((c) => [c.id, c.parentId]));
  const curCatExpenseRolled = rollupCategoryTotals(curCatExpense, parentById);
  const budgetItems = userBudgets.map((b) => {
    const cat = b.categoryId ? catMap.get(b.categoryId) : null;
    const spent = b.categoryId ? curCatExpenseRolled.get(b.categoryId) ?? 0 : curExpense;
    const limit = Number(b.amount) + Number(b.rolloverAmount ?? 0);
    const pct = limit > 0 ? (spent / limit) * 100 : 0;
    return {
      id: b.id,
      categoryId: b.categoryId,
      categoryName: cat?.name ?? "Total Bulanan",
      categoryIcon: cat?.icon ?? "PieChart",
      categoryColor: cat?.color ?? "#E2541B",
      limit,
      rolloverAmount: Number(b.rolloverAmount ?? 0),
      spent,
      remaining: limit - spent,
      pct,
    };
  });

  const recentTransactions = allRecentTxns.map((t) => {
    const cat = t.categoryId ? catMap.get(t.categoryId) : null;
    const isAdjustment =
      cat?.name === ADJUSTMENT_CATEGORY_NAME ||
      (t.tags ?? []).includes("penyesuaian-saldo");
    const isSystem = cat ? isSystemCategory(cat) : false;
    const w = walletMap.get(t.walletId);
    const toW = t.toWalletId ? walletMap.get(t.toWalletId) : null;
    return {
      id: t.id,
      type: t.type,
      amount: Number(t.amount),
      occurredAt: t.occurredAt.toISOString(),
      merchant: t.merchant,
      note: t.note,
      walletName: w?.name ?? "Dompet",
      toWalletName: toW?.name ?? null,
      categoryName:
        t.type === "transfer"
          ? "Transfer"
          : isAdjustment
            ? "Penyesuaian Saldo"
            : isSystem && cat
              ? systemCategoryLabel(cat.name)
              : cat?.name ?? "Lainnya",
      categoryIcon:
        t.type === "transfer"
          ? "ArrowLeftRight"
          : isAdjustment
            ? "Scale"
            : cat?.icon ?? "Tag",
      categoryColor: t.type === "transfer" ? "#2F6FEB" : cat?.color ?? "#E2541B",
    };
  });

  return {
    totalWalletBalance,
    netWorth,
    totalInvestmentValue: invData.summary.totalMarketValue,
    investmentUnrealizedPL: invData.summary.totalUnrealizedPL,
    investmentUnrealizedPLPct: invData.summary.totalUnrealizedPLPct,
    totalDebtRemaining,
    period: curRange.period,
    periodStart: curRange.start.toISOString(),
    periodEnd: curRange.end.toISOString(),
    monthStartDay: settings.monthStartDay,
    timezone: settings.timezone,
    currentMonth: {
      label: formatMonthYearID(
        Number(curRange.period.slice(0, 4)),
        Number(curRange.period.slice(5, 7)) - 1
      ),
      income: curIncome,
      expense: curExpense,
      net: curIncome - curExpense,
      incomeDeltaPct,
      expenseDeltaPct,
    },
    chartSeries: months,
    expenseCategories,
    incomeCategories,
    recentTransactions,
    budgets: budgetItems,
    wallets: walletsList,
    unreadNotifications: userNotifs.unreadCount,
    notifications: userNotifs.items,
  };
}

/**
 * Peringatan anggaran langsung saat pengeluaran dicatat (FR-B2):
 * menghormati preferensi budgetAlerts, didedupe per anggaran+periode+
 * ambang (80/100) sehingga tidak spam, dan mencakup anggaran total.
 * Cron menjalankan pemeriksaan yang sama untuk semua anggaran.
 */
export async function checkBudgetAlerts(
  userId: string,
  categoryId: string | null,
  occurredAt: Date
) {
  const [userRow] = await db
    .select({ notificationPrefs: users.notificationPrefs })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .catch(() => [null]);
  const prefs = normalizeNotificationPrefs(userRow?.notificationPrefs);
  if (!prefs.budgetAlerts) return;

  let candidateIds: string[] = [];
  if (categoryId) {
    const [catCheck] = await db
      .select({ name: categories.name, parentId: categories.parentId })
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
      .limit(1);
    if (!catCheck || catCheck.name === ADJUSTMENT_CATEGORY_NAME) return;
    candidateIds = [categoryId, catCheck.parentId].filter(
      (v): v is string => Boolean(v)
    );
  }

  const settings = await getUserPeriodSettings(userId);
  const period = periodForInstant(occurredAt, settings);
  const range = periodRange(period, settings);
  const periodBudgets = await selectBudgets(userId, period);
  const relevant = periodBudgets.filter(
    (row) =>
      row.categoryId === null ||
      (categoryId != null && candidateIds.includes(row.categoryId))
  );

  for (const b of relevant) {
    const limit = Number(b.amount) + Number(b.rolloverAmount ?? 0);
    if (limit <= 0) continue;
    // Terpakai dihitung per split bila transaksi dipecah (FR-T6).
    const periodTxns = (await sqlClient.query(
      `SELECT t.id, t.category_id AS "categoryId", t.amount
       FROM duitku.transactions t
       WHERE t.user_id = $1::uuid AND t.type = 'expense'
         AND t.deleted_at IS NULL
         AND t.occurred_at >= $2::timestamptz AND t.occurred_at < $3::timestamptz
         ${NOT_ADJUSTMENT_SQL}`,
      [userId, range.start.toISOString(), range.end.toISOString()]
    )) as unknown as { id: string; categoryId: string | null; amount: string }[];
    const alertSplits = await getSplitsMap(userId, periodTxns.map((t) => t.id));
    let childIds = new Set<string>();
    if (b.categoryId) {
      const childRows = (await sqlClient.query(
        `SELECT id FROM duitku.categories WHERE parent_id = $1::uuid AND user_id = $2::uuid`,
        [b.categoryId, userId]
      )) as unknown as { id: string }[];
      childIds = new Set(childRows.map((r) => String(r.id)));
    }
    let spentCalc = 0;
    for (const t of periodTxns) {
      const amt = Number(t.amount);
      if (!b.categoryId) {
        spentCalc += amt;
        continue;
      }
      for (const c of categoryContributions(
        { id: t.id, categoryId: t.categoryId, amount: amt },
        alertSplits
      )) {
        if (c.categoryId === b.categoryId || childIds.has(c.categoryId)) {
          spentCalc += c.amount;
        }
      }
    }
    const spentRows = [{ total: spentCalc }];
    const spent = Number(spentRows[0]?.total ?? 0);
    const pct = (spent / limit) * 100;
    const threshold = budgetAlertThreshold(spent, limit);
    if (!threshold) continue;

    let catName = "Total Bulanan";
    if (b.categoryId) {
      const [cat] = await db
        .select({ name: categories.name })
        .from(categories)
        .where(and(eq(categories.id, b.categoryId), eq(categories.userId, userId)))
        .limit(1);
      catName = cat?.name ?? "Kategori";
    }
    await createNotification(userId, {
      kind: threshold >= 100 ? "budget_over" : "budget_warn",
      title:
        threshold >= 100
          ? `Anggaran ${catName} terlewati!`
          : `Anggaran ${catName} mencapai ${Math.round(pct)}%`,
      body:
        threshold >= 100
          ? `Pengeluaran ${catName} periode ini sudah mencapai ${Math.round(pct)}% dari batas anggaran.`
          : `Pengeluaran ${catName} sudah mendekati batas anggaran periode ini (${Math.round(pct)}%).`,
      dedupeKey: `budget:${b.id}:${period}:${threshold}`,
      link: "/budgets",
      push: true,
    });
  }
}
