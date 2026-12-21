import { sqlClient, db } from "@/db";
import {
  transactions,
  budgets,
  categories,
  notifications,
  portfolios,
  assets,
  investmentTransactions,
  debts,
} from "@/db/schema";
import { eq, and, isNull, gte, lt, desc, asc } from "drizzle-orm";
import { formatShortMonthID, formatMonthYearID, toMonthPeriod } from "@/lib/format";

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

export async function getInvestmentPositions(userId: string) {
  const [userPortfolios, userAssets, txns] = await Promise.all([
    db.select().from(portfolios).where(eq(portfolios.userId, userId)).orderBy(asc(portfolios.createdAt)),
    db.select().from(assets).where(eq(assets.userId, userId)).orderBy(asc(assets.symbol)),
    db
      .select()
      .from(investmentTransactions)
      .where(and(eq(investmentTransactions.userId, userId), isNull(investmentTransactions.deletedAt)))
      .orderBy(asc(investmentTransactions.executedAt)),
  ]);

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

  for (const t of txns) {
    const key = `${t.portfolioId}::${t.assetId}`;
    const cur = stateMap.get(key) ?? {
      portfolioId: t.portfolioId,
      assetId: t.assetId,
      units: 0,
      avgCost: 0,
      realizedPL: 0,
      dividends: 0,
    };

    const qty = Number(t.quantity);
    const price = Number(t.price);
    const fee = Number(t.fee);
    const tax = Number(t.tax);
    const fx = Number(t.fxRate || 1);

    if (t.kind === "buy") {
      const totalBuyCost = qty * price * fx + fee + tax;
      const prevCost = cur.units * cur.avgCost;
      const newUnits = cur.units + qty;
      cur.avgCost = newUnits > 0 ? (prevCost + totalBuyCost) / newUnits : 0;
      cur.units = newUnits;
    } else if (t.kind === "sell") {
      const sellQty = Math.min(qty, cur.units > 0 ? cur.units : qty);
      const proceeds = sellQty * price * fx - fee - tax;
      const costBasis = sellQty * cur.avgCost;
      cur.realizedPL += proceeds - costBasis;
      cur.units = Math.max(0, cur.units - sellQty);
    } else if (t.kind === "dividend") {
      cur.dividends += qty * price * fx - fee - tax;
    } else if (t.kind === "split") {
      if (qty > 0 && cur.units > 0) {
        cur.units = cur.units * qty;
        cur.avgCost = cur.avgCost / qty;
      }
    } else if (t.kind === "fee") {
      cur.realizedPL -= fee + tax;
    }

    stateMap.set(key, cur);
  }

  const positions: AssetPosition[] = [];
  for (const st of stateMap.values()) {
    const asset = assetMap.get(st.assetId);
    const portfolio = portfolioMap.get(st.portfolioId);
    if (!asset || !portfolio) continue;
    const lastPrice = asset.lastPrice != null ? Number(asset.lastPrice) : st.avgCost;
    const totalCost = st.units * st.avgCost;
    const marketValue = st.units * lastPrice;
    const unrealizedPL = marketValue - totalCost;
    const unrealizedPLPct = totalCost > 0 ? (unrealizedPL / totalCost) * 100 : 0;

    positions.push({
      assetId: asset.id,
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      type: asset.type,
      symbol: asset.symbol,
      name: asset.name,
      currency: asset.currency.trim(),
      units: st.units,
      avgCost: st.avgCost,
      totalCost,
      lastPrice,
      lastPriceAt: asset.lastPriceAt ? asset.lastPriceAt.toISOString() : null,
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

  return {
    portfolios: userPortfolios,
    assets: userAssets.map((a) => ({
      ...a,
      currency: a.currency.trim(),
      lastPrice: a.lastPrice != null ? Number(a.lastPrice) : null,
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

export async function getDashboardData(userId: string) {
  const now = new Date();
  const curMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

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
        })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt)))
        .orderBy(desc(transactions.occurredAt))
        .limit(8),
      db
        .select({
          type: transactions.type,
          amount: transactions.amount,
          occurredAt: transactions.occurredAt,
          categoryId: transactions.categoryId,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            isNull(transactions.deletedAt),
            gte(transactions.occurredAt, sixMonthsAgo),
            lt(transactions.occurredAt, nextMonthStart)
          )
        ),
      db
        .select()
        .from(categories)
        .where(and(eq(categories.userId, userId), isNull(categories.archivedAt)))
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
      db
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, userId), eq(budgets.period, toMonthPeriod(now)))),
      getInvestmentPositions(userId),
      db.select().from(debts).where(and(eq(debts.userId, userId), isNull(debts.settledAt))),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(10),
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

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push({
      key,
      label: formatShortMonthID(d.getMonth()),
      fullLabel: formatMonthYearID(d.getFullYear(), d.getMonth()),
      income: 0,
      expense: 0,
    });
  }
  const monthMap = new Map(months.map((m) => [m.key, m]));

  // Category totals: current month vs previous month
  const curCatExpense = new Map<string, number>();
  const prevCatExpense = new Map<string, number>();
  const curCatIncome = new Map<string, number>();
  const prevCatIncome = new Map<string, number>();

  let curIncome = 0;
  let curExpense = 0;
  let prevIncome = 0;
  let prevExpense = 0;

  for (const t of sixMonthTxns) {
    const dt = new Date(t.occurredAt);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const amt = Number(t.amount);
    const m = monthMap.get(key);
    if (m) {
      if (t.type === "income") m.income += amt;
      if (t.type === "expense") m.expense += amt;
    }

    if (dt >= curMonthStart && dt < nextMonthStart) {
      if (t.type === "income") {
        curIncome += amt;
        if (t.categoryId) curCatIncome.set(t.categoryId, (curCatIncome.get(t.categoryId) ?? 0) + amt);
      } else if (t.type === "expense") {
        curExpense += amt;
        if (t.categoryId) curCatExpense.set(t.categoryId, (curCatExpense.get(t.categoryId) ?? 0) + amt);
      }
    } else if (dt >= prevMonthStart && dt < curMonthStart) {
      if (t.type === "income") {
        prevIncome += amt;
        if (t.categoryId) prevCatIncome.set(t.categoryId, (prevCatIncome.get(t.categoryId) ?? 0) + amt);
      } else if (t.type === "expense") {
        prevExpense += amt;
        if (t.categoryId) prevCatExpense.set(t.categoryId, (prevCatExpense.get(t.categoryId) ?? 0) + amt);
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
    const typedCats = userCategories.filter((c) => c.type === type);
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

  const expenseCategories = buildCategoryTiles(curCatExpense, prevCatExpense, "expense");
  const incomeCategories = buildCategoryTiles(curCatIncome, prevCatIncome, "income");

  // Budget summary
  const budgetItems = userBudgets.map((b) => {
    const cat = b.categoryId ? catMap.get(b.categoryId) : null;
    const spent = b.categoryId ? curCatExpense.get(b.categoryId) ?? 0 : curExpense;
    const limit = Number(b.amount);
    const pct = limit > 0 ? (spent / limit) * 100 : 0;
    return {
      id: b.id,
      categoryId: b.categoryId,
      categoryName: cat?.name ?? "Total Bulanan",
      categoryIcon: cat?.icon ?? "PieChart",
      categoryColor: cat?.color ?? "#E2541B",
      limit,
      spent,
      remaining: limit - spent,
      pct,
    };
  });

  const recentTransactions = allRecentTxns.map((t) => {
    const cat = t.categoryId ? catMap.get(t.categoryId) : null;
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
      categoryName: t.type === "transfer" ? "Transfer" : cat?.name ?? "Lainnya",
      categoryIcon: t.type === "transfer" ? "ArrowLeftRight" : cat?.icon ?? "Tag",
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
    currentMonth: {
      label: formatMonthYearID(now.getFullYear(), now.getMonth()),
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
    unreadNotifications: userNotifs.filter((n) => !n.readAt).length,
    notifications: userNotifs.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

export async function checkBudgetAlerts(
  userId: string,
  categoryId: string | null,
  occurredAt: Date
) {
  if (!categoryId) return;
  const period = toMonthPeriod(occurredAt);
  const matching = await db
    .select()
    .from(budgets)
    .where(
      and(
        eq(budgets.userId, userId),
        eq(budgets.categoryId, categoryId),
        eq(budgets.period, period)
      )
    )
    .limit(1);

  if (matching.length === 0) return;
  const b = matching[0];
  const limit = Number(b.amount);
  if (limit <= 0) return;

  const start = new Date(occurredAt.getFullYear(), occurredAt.getMonth(), 1);
  const end = new Date(occurredAt.getFullYear(), occurredAt.getMonth() + 1, 1);

  const spentRows = await sqlClient`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM duitku.transactions
    WHERE user_id = ${userId}::uuid
      AND type = 'expense'
      AND category_id = ${categoryId}::uuid
      AND deleted_at IS NULL
      AND occurred_at >= ${start.toISOString()}::timestamptz
      AND occurred_at < ${end.toISOString()}::timestamptz
  `;
  const spent = Number(spentRows[0]?.total ?? 0);
  const pct = (spent / limit) * 100;

  if (pct >= 80) {
    const [cat] = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    const catName = cat?.name ?? "Kategori";
    const over = pct >= 100;
    await db.insert(notifications).values({
      userId,
      kind: over ? "budget_over" : "budget_warn",
      title: over
        ? `Anggaran ${catName} terlewati!`
        : `Anggaran ${catName} mencapai ${Math.round(pct)}%`,
      body: over
        ? `Pengeluaran ${catName} bulan ini sudah mencapai ${Math.round(pct)}% dari batas anggaran.`
        : `Pengeluaran ${catName} sudah mendekati batas anggaran bulan ini.`,
    });
  }
}
