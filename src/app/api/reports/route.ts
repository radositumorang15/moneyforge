import { NextResponse } from "next/server";
import { and, eq, isNull, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { transactions, categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";
import { formatShortMonthID, formatMonthYearID } from "@/lib/format";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const rangeMonths = Math.min(12, Math.max(3, Number(searchParams.get("months") || 6)));

  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (rangeMonths - 1), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [txns, cats, walletsList] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          isNull(transactions.deletedAt),
          gte(transactions.occurredAt, start),
          lt(transactions.occurredAt, end)
        )
      ),
    db.select().from(categories).where(eq(categories.userId, user.id)),
    getWalletsWithBalances(user.id),
  ]);

  const catMap = new Map(cats.map((c) => [c.id, c]));

  const monthly: {
    key: string;
    label: string;
    fullLabel: string;
    income: number;
    expense: number;
    net: number;
    savingsRatio: number;
  }[] = [];

  for (let i = rangeMonths - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthly.push({
      key,
      label: formatShortMonthID(d.getMonth()),
      fullLabel: formatMonthYearID(d.getFullYear(), d.getMonth()),
      income: 0,
      expense: 0,
      net: 0,
      savingsRatio: 0,
    });
  }
  const mMap = new Map(monthly.map((m) => [m.key, m]));

  const expenseByCat = new Map<string, number>();
  const incomeByCat = new Map<string, number>();

  for (const t of txns) {
    const dt = new Date(t.occurredAt);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const amt = Number(t.amount);
    const m = mMap.get(key);
    if (m) {
      if (t.type === "income") m.income += amt;
      if (t.type === "expense") m.expense += amt;
    }
    if (t.type === "expense" && t.categoryId) {
      expenseByCat.set(t.categoryId, (expenseByCat.get(t.categoryId) ?? 0) + amt);
    } else if (t.type === "income" && t.categoryId) {
      incomeByCat.set(t.categoryId, (incomeByCat.get(t.categoryId) ?? 0) + amt);
    }
  }

  for (const m of monthly) {
    m.net = m.income - m.expense;
    m.savingsRatio = m.income > 0 ? ((m.income - m.expense) / m.income) * 100 : 0;
  }

  const totalIncome = monthly.reduce((s, m) => s + m.income, 0);
  const totalExpense = monthly.reduce((s, m) => s + m.expense, 0);
  const avgSavingsRatio =
    totalIncome > 0 ? ((totalIncome - totalExpense) / totalIncome) * 100 : 0;

  const expenseBreakdown = Array.from(expenseByCat.entries())
    .map(([catId, value]) => {
      const c = catMap.get(catId);
      return {
        id: catId,
        name: c?.name ?? "Lainnya",
        icon: c?.icon ?? "Tag",
        color: c?.color ?? "#E2541B",
        value,
        pct: totalExpense > 0 ? (value / totalExpense) * 100 : 0,
      };
    })
    .sort((a, b) => b.value - a.value);

  const incomeBreakdown = Array.from(incomeByCat.entries())
    .map(([catId, value]) => {
      const c = catMap.get(catId);
      return {
        id: catId,
        name: c?.name ?? "Lainnya",
        icon: c?.icon ?? "Tag",
        color: c?.color ?? "#1E9E5A",
        value,
        pct: totalIncome > 0 ? (value / totalIncome) * 100 : 0,
      };
    })
    .sort((a, b) => b.value - a.value);

  return NextResponse.json({
    rangeMonths,
    summary: {
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      avgSavingsRatio,
    },
    monthly,
    expenseBreakdown,
    incomeBreakdown,
    wallets: walletsList,
  });
}
