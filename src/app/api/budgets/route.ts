import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { budgets, categories, goals } from "@/db/schema";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { periodForInstant, periodRange, shiftPeriodKey } from "@/lib/period";
import { projectGoalCompletion } from "@/lib/planning-math";
import { budgetHeaderTotals, rolloverCarry } from "@/lib/money-math";
import {
  getOwnedCategory,
  getOwnedWallet,
  getOrCreateSystemCategory,
  SYSTEM_CATEGORIES,
  NOT_ADJUSTMENT_SQL,
} from "@/server/services/ownership";
import {
  getUserPeriodSettings,
  getWalletsWithBalances,
  selectBudgets,
  rollupCategoryTotals,
  getSplitsMap,
  categoryContributions,
  type BudgetRow,
} from "@/server/services/finance";

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/;

function isValidPeriod(v: string): boolean {
  if (!PERIOD_RE.test(v)) return false;
  const year = Number(v.slice(0, 4));
  return year >= 1970 && year <= 2100;
}

/** Pengeluaran per kategori (sudah rollup subkategori) pada satu periode. */
async function spentForPeriod(
  userId: string,
  period: string,
  settings: Awaited<ReturnType<typeof getUserPeriodSettings>>
): Promise<{ byCategory: Map<string, number>; total: number }> {
  const range = periodRange(period, settings);
  const [rows, cats] = await Promise.all([
    sqlClient.query(
      `SELECT t.id, t.category_id AS "categoryId", t.amount
       FROM duitku.transactions t
       WHERE t.user_id = $1::uuid
         AND t.type = 'expense'
         AND t.deleted_at IS NULL
         AND t.occurred_at >= $2::timestamptz
         AND t.occurred_at < $3::timestamptz
         ${NOT_ADJUSTMENT_SQL}`,
      [userId, range.start.toISOString(), range.end.toISOString()]
    ) as unknown as Promise<{ id: string; categoryId: string | null; amount: string }[]>,
    db
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(eq(categories.userId, userId)),
  ]);
  const raw = new Map<string, number>();
  let total = 0;
  const splitsMap = await getSplitsMap(userId, rows.map((t) => t.id));
  for (const t of rows) {
    const amt = Number(t.amount);
    total += amt;
    // Per kategori dihitung per split (FR-T6); total tetap nominal induk.
    for (const c of categoryContributions(
      { id: t.id, categoryId: t.categoryId, amount: amt },
      splitsMap
    )) {
      raw.set(c.categoryId, (raw.get(c.categoryId) ?? 0) + c.amount);
    }
  }
  const parentById = new Map(cats.map((c) => [c.id, c.parentId]));
  return { byCategory: rollupCategoryTotals(raw, parentById), total };
}

/**
 * Sisa anggaran periode sebelumnya yang dibawa masuk (rollover):
 * max(0, batas efektif periode lalu - terpakai periode lalu).
 * 0 bila tidak ada anggaran periode lalu untuk kategori yang sama.
 */
async function rolloverCarryFor(
  userId: string,
  categoryId: string | null,
  period: string,
  settings: Awaited<ReturnType<typeof getUserPeriodSettings>>
): Promise<number> {
  const prevPeriod = shiftPeriodKey(period, -1);
  const prevBudgets = await selectBudgets(userId, prevPeriod);
  const prev = prevBudgets.find((b) => b.categoryId === categoryId);
  if (!prev) return 0;
  const prevLimit = Number(prev.amount) + Number(prev.rolloverAmount ?? 0);
  const spent = await spentForPeriod(userId, prevPeriod, settings);
  const prevSpent = categoryId
    ? spent.byCategory.get(categoryId) ?? 0
    : spent.total;
  return rolloverCarry(prevLimit, prevSpent);
}

async function insertBudgetRow(
  userId: string,
  categoryId: string | null,
  period: string,
  amount: number,
  rollover: boolean,
  rolloverAmount: number
): Promise<boolean> {
  try {
    const inserted = await db
      .insert(budgets)
      .values({
        userId,
        categoryId,
        period,
        amount: amount.toFixed(2),
        rollover,
        rolloverAmount: rolloverAmount.toFixed(2),
      })
      .onConflictDoNothing()
      .returning({ id: budgets.id });
    return inserted.length > 0;
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    if (rolloverAmount > 0) throw err; // butuh kolom rollover_amount
    const rows = await sqlClient.query(
      `INSERT INTO duitku.budgets (user_id, category_id, period, amount, rollover)
       VALUES ($1::uuid, $2::uuid, $3::date, $4::numeric, $5)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [userId, categoryId, period, amount.toFixed(2), rollover]
    );
    return rows.length > 0;
  }
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const settings = await getUserPeriodSettings(user.id);
  const { searchParams } = new URL(req.url);
  const periodParam =
    searchParams.get("period") || periodForInstant(new Date(), settings);
  if (!isValidPeriod(periodParam)) {
    return NextResponse.json(
      { error: "Parameter period harus berformat YYYY-MM-01" },
      { status: 400 }
    );
  }
  const range = periodRange(periodParam, settings);

  const [userBudgets, userCats, spent, userGoals, walletsList, contribRows] =
    await Promise.all([
      selectBudgets(user.id, periodParam),
      db
        .select()
        .from(categories)
        .where(and(eq(categories.userId, user.id), isNull(categories.archivedAt))),
      spentForPeriod(user.id, periodParam, settings),
      db.select().from(goals).where(eq(goals.userId, user.id)),
      getWalletsWithBalances(user.id),
      sqlClient.query(
        `SELECT gc.id, gc.goal_id AS "goalId", gc.amount, gc.wallet_id AS "walletId",
                gc.note, gc.contributed_at AS "contributedAt",
                to_jsonb(gc)->>'transaction_id' AS "transactionId"
         FROM duitku.goal_contributions gc
         WHERE gc.user_id = $1::uuid
         ORDER BY gc.contributed_at DESC`,
        [user.id]
      ) as unknown as Promise<
        {
          id: string;
          goalId: string;
          amount: string;
          walletId: string | null;
          note: string | null;
          contributedAt: string;
          transactionId: string | null;
        }[]
      >,
    ]);

  const catMap = new Map(userCats.map((c) => [c.id, c]));
  const walletNameById = new Map(walletsList.map((w) => [w.id, w.name]));

  const budgetList = userBudgets.map((b) => {
    const cat = b.categoryId ? catMap.get(b.categoryId) : null;
    const parent = cat?.parentId ? catMap.get(cat.parentId) : null;
    const spentAmt = b.categoryId
      ? spent.byCategory.get(b.categoryId) ?? 0
      : spent.total;
    const baseAmount = Number(b.amount);
    const rolloverAmount = Number(b.rolloverAmount ?? 0);
    const limit = baseAmount + rolloverAmount;
    return {
      id: b.id,
      categoryId: b.categoryId,
      categoryName: cat
        ? parent
          ? `${parent.name} › ${cat.name}`
          : cat.name
        : "Anggaran Total Bulanan",
      categoryIcon: cat?.icon ?? "PieChart",
      categoryColor: cat?.color ?? "#E2541B",
      period: b.period,
      /** Batas efektif (termasuk rollover masuk). */
      amount: limit,
      baseAmount,
      rolloverAmount,
      spent: spentAmt,
      remaining: limit - spentAmt,
      pct: limit > 0 ? (spentAmt / limit) * 100 : 0,
      rollover: b.rollover,
    };
  });

  const contribsByGoal = new Map<string, typeof contribRows>();
  for (const c of contribRows) {
    const arr = contribsByGoal.get(c.goalId) ?? [];
    arr.push(c);
    contribsByGoal.set(c.goalId, arr);
  }

  const now = new Date();
  const goalList = userGoals.map((g) => {
    const target = Number(g.targetAmount);
    const current = Number(g.currentAmount);
    const contribs = contribsByGoal.get(g.id) ?? [];
    const projection = projectGoalCompletion({
      targetAmount: target,
      currentAmount: current,
      contributions: contribs.map((c) => ({
        amount: Number(c.amount),
        contributedAt: new Date(c.contributedAt),
      })),
      now,
    });
    return {
      id: g.id,
      name: g.name,
      targetAmount: target,
      currentAmount: current,
      pct: target > 0 ? Math.min(100, (current / target) * 100) : 0,
      deadline: g.deadline,
      icon: g.icon,
      color: g.color,
      overTarget: current > target,
      projection: {
        avgMonthlyContribution: Math.round(projection.avgMonthlyContribution),
        estimatedDate: projection.estimatedDate,
        monthsRemaining:
          projection.monthsRemaining != null
            ? Math.round(projection.monthsRemaining * 10) / 10
            : null,
        reached: projection.reached,
      },
      contributions: contribs.slice(0, 20).map((c) => ({
        id: c.id,
        amount: Number(c.amount),
        walletId: c.walletId,
        walletName: c.walletId ? walletNameById.get(c.walletId) ?? null : null,
        note: c.note,
        contributedAt: new Date(c.contributedAt).toISOString(),
        transactionId: c.transactionId,
      })),
    };
  });

  // Header tidak dobel hitung: bila ada anggaran total, header memakai
  // anggaran total saja; anggaran per kategori adalah rincian di dalamnya.
  // Tanpa anggaran total, header menjumlah anggaran per kategori, dan
  // terpakai dihitung dari kategori-kategori tersebut saja.
  const header = budgetHeaderTotals(
    budgetList.map((b) => ({ categoryId: b.categoryId, limit: b.amount, spent: b.spent }))
  );
  const summary = { totalBudget: header.totalBudget, totalSpent: header.totalSpent };

  return NextResponse.json({
    period: periodParam,
    periodStart: range.start.toISOString(),
    periodEnd: range.end.toISOString(),
    monthStartDay: settings.monthStartDay,
    timezone: settings.timezone,
    summary,
    budgets: budgetList,
    goals: goalList,
    wallets: walletsList.map((w) => ({ id: w.id, name: w.name, balance: w.balance })),
    expenseCategories: userCats
      .filter((c) => c.type === "expense")
      .map((c) => ({
        id: c.id,
        name: c.name,
        parentId: c.parentId,
        parentName: c.parentId ? catMap.get(c.parentId)?.name ?? null : null,
      })),
  });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert_budget"),
    categoryId: z.string().uuid().nullable(),
    period: z.string().refine(isValidPeriod, "Periode harus berformat YYYY-MM-01"),
    amount: z.number().nonnegative("Nominal anggaran tidak boleh negatif"),
    rollover: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("copy_previous_budgets"),
    period: z.string().refine(isValidPeriod, "Periode harus berformat YYYY-MM-01"),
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
    deadline: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Tenggat harus berformat YYYY-MM-DD")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Tenggat tidak valid")
      .nullable()
      .optional(),
    color: z.string().default("#E2541B"),
  }),
  z.object({
    action: z.literal("contribute_goal"),
    goalId: z.string().uuid(),
    amount: z.number().positive("Nominal kontribusi harus lebih dari 0"),
    walletId: z.string().uuid("Dompet sumber wajib dipilih"),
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

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const settings = await getUserPeriodSettings(user.id);

  if (d.action === "upsert_budget") {
    if (d.categoryId) {
      const category = await getOwnedCategory(user.id, d.categoryId);
      if (!category) {
        return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
      }
      if (category.type !== "expense") {
        return NextResponse.json(
          { error: "Anggaran hanya untuk kategori pengeluaran" },
          { status: 400 }
        );
      }
    }
    const existing = (await selectBudgets(user.id, d.period)).filter(
      (b) => b.categoryId === d.categoryId
    );
    const rollover = d.rollover ?? existing[0]?.rollover ?? false;

    try {
      if (existing.length > 0) {
        const cur = existing[0];
        // Rollover baru dinyalakan -> hitung sisa periode lalu.
        // Rollover dimatikan -> sisa yang dibawa dibuang.
        let rolloverAmount = Number(cur.rolloverAmount ?? 0);
        if (!rollover) rolloverAmount = 0;
        else if (!cur.rollover) {
          rolloverAmount = await rolloverCarryFor(user.id, d.categoryId, d.period, settings);
        }
        try {
          await db
            .update(budgets)
            .set({
              amount: d.amount.toFixed(2),
              rollover,
              rolloverAmount: rolloverAmount.toFixed(2),
            })
            .where(and(eq(budgets.id, cur.id), eq(budgets.userId, user.id)));
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          if (rolloverAmount > 0) throw err;
          await sqlClient.query(
            `UPDATE duitku.budgets SET amount = $1::numeric, rollover = $2
             WHERE id = $3::uuid AND user_id = $4::uuid`,
            [d.amount.toFixed(2), rollover, cur.id, user.id]
          );
        }
        // Bersihkan duplikat lama (terutama anggaran total yang lolos dari
        // UNIQUE karena category_id NULL) agar tidak dobel hitung.
        for (const dup of existing.slice(1)) {
          await db
            .delete(budgets)
            .where(and(eq(budgets.id, dup.id), eq(budgets.userId, user.id)));
        }
        return NextResponse.json({ ok: true, rolloverAmount });
      }
      const rolloverAmount = rollover
        ? await rolloverCarryFor(user.id, d.categoryId, d.period, settings)
        : 0;
      await insertBudgetRow(user.id, d.categoryId, d.period, d.amount, rollover, rolloverAmount);
      return NextResponse.json({ ok: true, rolloverAmount });
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      throw err;
    }
  }

  if (d.action === "copy_previous_budgets") {
    const prevPeriod = shiftPeriodKey(d.period, -1);
    const [prevBudgets, existing] = await Promise.all([
      selectBudgets(user.id, prevPeriod),
      selectBudgets(user.id, d.period),
    ]);
    if (prevBudgets.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada anggaran pada periode sebelumnya untuk disalin." },
        { status: 400 }
      );
    }
    const existingKeys = new Set(existing.map((b) => b.categoryId ?? "__total__"));
    let copied = 0;
    let skipped = 0;
    try {
      for (const prev of prevBudgets) {
        const key = prev.categoryId ?? "__total__";
        if (existingKeys.has(key)) {
          skipped++;
          continue;
        }
        const rolloverAmount = prev.rollover
          ? await rolloverCarryFor(user.id, prev.categoryId, d.period, settings)
          : 0;
        const inserted = await insertBudgetRow(
          user.id,
          prev.categoryId,
          d.period,
          Number(prev.amount),
          prev.rollover,
          rolloverAmount
        );
        if (inserted) copied++;
        else skipped++;
      }
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      throw err;
    }
    return NextResponse.json({ ok: true, copied, skipped, fromPeriod: prevPeriod });
  }

  if (d.action === "delete_budget") {
    const deleted = await db
      .delete(budgets)
      .where(and(eq(budgets.id, d.id), eq(budgets.userId, user.id)))
      .returning({ id: budgets.id });
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Anggaran tidak ditemukan" }, { status: 404 });
    }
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
      .select({ id: goals.id, name: goals.name })
      .from(goals)
      .where(and(eq(goals.id, d.goalId), eq(goals.userId, user.id)))
      .limit(1);
    if (!goal) return NextResponse.json({ error: "Target tidak ditemukan" }, { status: 404 });
    if (!(await getOwnedWallet(user.id, d.walletId))) {
      return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
    }
    const systemCatId = await getOrCreateSystemCategory(
      user.id,
      "expense",
      SYSTEM_CATEGORIES.goalSaving
    );

    // Atomik satu statement: kunci baris target, buat transaksi dompet
    // (saldo berkurang), catat kontribusi tertaut, naikkan current_amount.
    // Over-contribute diizinkan; respons menandai overTarget.
    const runCte = (withLink: boolean) =>
      sqlClient.query(
        `WITH goal AS (
           SELECT id, name, target_amount FROM duitku.goals
           WHERE id = $1::uuid AND user_id = $2::uuid
           FOR UPDATE
         ),
         txn AS (
           INSERT INTO duitku.transactions
             (user_id, type, wallet_id, category_id, amount, occurred_at, merchant, note)
           SELECT $2::uuid, 'expense', $3::uuid, $4::uuid, $5::numeric, now(),
                  'Tabungan: ' || goal.name, $6
           FROM goal
           RETURNING id
         ),
         contrib AS (
           INSERT INTO duitku.goal_contributions
             (user_id, goal_id, amount, wallet_id, note${withLink ? ", transaction_id" : ""})
           SELECT $2::uuid, goal.id, $5::numeric, $3::uuid, $6${
             withLink ? ", (SELECT id FROM txn)" : ""
           }
           FROM goal
           RETURNING id
         ),
         upd AS (
           UPDATE duitku.goals
           SET current_amount = current_amount + $5::numeric
           WHERE id IN (SELECT id FROM goal)
           RETURNING current_amount, target_amount
         )
         SELECT (SELECT current_amount FROM upd) AS current_amount,
                (SELECT target_amount FROM upd) AS target_amount,
                (SELECT id FROM txn) AS transaction_id`,
        [d.goalId, user.id, d.walletId, systemCatId, d.amount.toFixed(2), d.note || null]
      );

    let rows: Record<string, unknown>[];
    try {
      rows = (await runCte(true)) as unknown as Record<string, unknown>[];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      // Pra-migrasi kolom transaction_id: tetap atomik & saldo berkurang,
      // hanya tautan kontribusi->transaksi yang belum tersimpan.
      rows = (await runCte(false)) as unknown as Record<string, unknown>[];
    }
    const current = Number(rows[0]?.current_amount ?? 0);
    const target = Number(rows[0]?.target_amount ?? 0);
    return NextResponse.json({
      ok: true,
      currentAmount: current,
      targetAmount: target,
      overTarget: current > target,
      transactionId: rows[0]?.transaction_id ?? null,
    });
  }

  if (d.action === "delete_goal") {
    const deleted = await db
      .delete(goals)
      .where(and(eq(goals.id, d.id), eq(goals.userId, user.id)))
      .returning({ id: goals.id });
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Target tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Aksi tidak dikenal" }, { status: 400 });
}

// BudgetRow diekspor ulang untuk pemanggil lama bila ada.
export type { BudgetRow };
