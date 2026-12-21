import { NextResponse } from "next/server";
import { and, eq, isNull, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { budgets, categories, transactions, goals, goalContributions } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { toMonthPeriod } from "@/lib/format";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const periodParam = searchParams.get("period") || toMonthPeriod(new Date());
  const periodDate = new Date(periodParam);
  const monthStart = new Date(periodDate.getFullYear(), periodDate.getMonth(), 1);
  const monthEnd = new Date(periodDate.getFullYear(), periodDate.getMonth() + 1, 1);

  const [userBudgets, userCats, monthExpenses, userGoals] = await Promise.all([
    db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, user.id), eq(budgets.period, periodParam))),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.userId, user.id), isNull(categories.archivedAt))),
    db
      .select({
        categoryId: transactions.categoryId,
        amount: transactions.amount,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          eq(transactions.type, "expense"),
          isNull(transactions.deletedAt),
          gte(transactions.occurredAt, monthStart),
          lt(transactions.occurredAt, monthEnd)
        )
      ),
    db.select().from(goals).where(eq(goals.userId, user.id)),
  ]);

  const catMap = new Map(userCats.map((c) => [c.id, c]));
  const spentByCat = new Map<string, number>();
  let totalSpent = 0;

  for (const t of monthExpenses) {
    const amt = Number(t.amount);
    totalSpent += amt;
    if (t.categoryId) {
      spentByCat.set(t.categoryId, (spentByCat.get(t.categoryId) ?? 0) + amt);
    }
  }

  const budgetList = userBudgets.map((b) => {
    const cat = b.categoryId ? catMap.get(b.categoryId) : null;
    const spent = b.categoryId ? spentByCat.get(b.categoryId) ?? 0 : totalSpent;
    const limit = Number(b.amount);
    return {
      id: b.id,
      categoryId: b.categoryId,
      categoryName: cat?.name ?? "Anggaran Total Bulanan",
      categoryIcon: cat?.icon ?? "PieChart",
      categoryColor: cat?.color ?? "#E2541B",
      period: b.period,
      amount: limit,
      spent,
      remaining: limit - spent,
      pct: limit > 0 ? (spent / limit) * 100 : 0,
      rollover: b.rollover,
    };
  });

  const goalList = userGoals.map((g) => {
    const target = Number(g.targetAmount);
    const current = Number(g.currentAmount);
    return {
      id: g.id,
      name: g.name,
      targetAmount: target,
      currentAmount: current,
      pct: target > 0 ? Math.min(100, (current / target) * 100) : 0,
      deadline: g.deadline,
      icon: g.icon,
      color: g.color,
    };
  });

  return NextResponse.json({
    period: periodParam,
    budgets: budgetList,
    goals: goalList,
    expenseCategories: userCats.filter((c) => c.type === "expense"),
  });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert_budget"),
    categoryId: z.string().uuid().nullable(),
    period: z.string(),
    amount: z.number().nonnegative(),
    rollover: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("delete_budget"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("create_goal"),
    name: z.string().trim().min(1).max(80),
    targetAmount: z.number().positive(),
    currentAmount: z.number().nonnegative().default(0),
    deadline: z.string().nullable().optional(),
    color: z.string().default("#E2541B"),
  }),
  z.object({
    action: z.literal("contribute_goal"),
    goalId: z.string().uuid(),
    amount: z.number().positive(),
    note: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal("delete_goal"),
    id: z.string().uuid(),
  }),
]);

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }

  const d = parsed.data;

  if (d.action === "upsert_budget") {
    const existing = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.userId, user.id),
          eq(budgets.period, d.period),
          d.categoryId ? eq(budgets.categoryId, d.categoryId) : isNull(budgets.categoryId)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(budgets)
        .set({ amount: d.amount.toFixed(2), rollover: d.rollover ?? false })
        .where(eq(budgets.id, existing[0].id));
    } else {
      await db.insert(budgets).values({
        userId: user.id,
        categoryId: d.categoryId,
        period: d.period,
        amount: d.amount.toFixed(2),
        rollover: d.rollover ?? false,
      });
    }
    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_budget") {
    await db
      .delete(budgets)
      .where(and(eq(budgets.id, d.id), eq(budgets.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  if (d.action === "create_goal") {
    const [created] = await db
      .insert(goals)
      .values({
        userId: user.id,
        name: d.name,
        targetAmount: d.targetAmount.toFixed(2),
        currentAmount: d.currentAmount.toFixed(2),
        deadline: d.deadline || null,
        color: d.color,
      })
      .returning();
    return NextResponse.json({ goal: created }, { status: 201 });
  }

  if (d.action === "contribute_goal") {
    const [goal] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, d.goalId), eq(goals.userId, user.id)))
      .limit(1);
    if (!goal) return NextResponse.json({ error: "Target tidak ditemukan" }, { status: 404 });

    await db.insert(goalContributions).values({
      userId: user.id,
      goalId: d.goalId,
      amount: d.amount.toFixed(2),
      note: d.note || null,
    });

    const nextAmount = Number(goal.currentAmount) + d.amount;
    await db
      .update(goals)
      .set({ currentAmount: nextAmount.toFixed(2) })
      .where(eq(goals.id, goal.id));

    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_goal") {
    await db.delete(goals).where(and(eq(goals.id, d.id), eq(goals.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
