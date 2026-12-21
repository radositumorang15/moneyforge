import { NextResponse } from "next/server";
import { and, eq, isNull, desc, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { transactions, categories, wallets } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { checkBudgetAlerts } from "@/server/services/finance";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const walletId = searchParams.get("walletId");
  const categoryId = searchParams.get("categoryId");
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const conditions = [eq(transactions.userId, user.id), isNull(transactions.deletedAt)];
  if (type === "income" || type === "expense" || type === "transfer") {
    conditions.push(eq(transactions.type, type));
  }
  if (walletId) conditions.push(eq(transactions.walletId, walletId));
  if (categoryId) conditions.push(eq(transactions.categoryId, categoryId));
  if (from) conditions.push(gte(transactions.occurredAt, new Date(from)));
  if (to) conditions.push(lte(transactions.occurredAt, new Date(to)));

  const [rows, userCats, userWallets] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAt))
      .limit(200),
    db.select().from(categories).where(eq(categories.userId, user.id)),
    db.select({ id: wallets.id, name: wallets.name }).from(wallets).where(eq(wallets.userId, user.id)),
  ]);

  const catMap = new Map(userCats.map((c) => [c.id, c]));
  const wMap = new Map(userWallets.map((w) => [w.id, w]));

  const formatted = rows
    .map((t) => {
      const cat = t.categoryId ? catMap.get(t.categoryId) : null;
      const w = wMap.get(t.walletId);
      const toW = t.toWalletId ? wMap.get(t.toWalletId) : null;
      return {
        id: t.id,
        type: t.type,
        amount: Number(t.amount),
        walletId: t.walletId,
        walletName: w?.name ?? "Dompet",
        toWalletId: t.toWalletId,
        toWalletName: toW?.name ?? null,
        categoryId: t.categoryId,
        categoryName: t.type === "transfer" ? "Transfer" : cat?.name ?? "Lainnya",
        categoryIcon: t.type === "transfer" ? "ArrowLeftRight" : cat?.icon ?? "Tag",
        categoryColor: t.type === "transfer" ? "#2F6FEB" : cat?.color ?? "#E2541B",
        occurredAt: t.occurredAt.toISOString(),
        merchant: t.merchant,
        note: t.note,
        tags: t.tags ?? [],
      };
    })
    .filter((item) => {
      if (!q) return true;
      return (
        (item.merchant?.toLowerCase().includes(q) ?? false) ||
        (item.note?.toLowerCase().includes(q) ?? false) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.walletName.toLowerCase().includes(q) ||
        item.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });

  return NextResponse.json({ transactions: formatted });
}

const createTxnSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  amount: z.number().positive("Nominal harus lebih dari 0"),
  walletId: z.string().uuid("Dompet wajib dipilih"),
  toWalletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  occurredAt: z.string().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  tags: z.array(z.string().trim().max(30)).optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = createTxnSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data transaksi tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.type === "transfer") {
    if (!d.toWalletId) {
      return NextResponse.json({ error: "Dompet tujuan wajib dipilih" }, { status: 400 });
    }
    if (d.toWalletId === d.walletId) {
      return NextResponse.json({ error: "Dompet asal dan tujuan harus berbeda" }, { status: 400 });
    }
  } else if (!d.categoryId) {
    return NextResponse.json({ error: "Kategori wajib dipilih" }, { status: 400 });
  }

  // Verify wallet ownership
  const ownedWallets = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(and(eq(wallets.id, d.walletId), eq(wallets.userId, user.id)))
    .limit(1);
  if (ownedWallets.length === 0) {
    return NextResponse.json({ error: "Dompet tidak valid" }, { status: 403 });
  }

  const occurredAt = d.occurredAt ? new Date(d.occurredAt) : new Date();

  const [created] = await db
    .insert(transactions)
    .values({
      userId: user.id,
      type: d.type,
      walletId: d.walletId,
      toWalletId: d.type === "transfer" ? d.toWalletId! : null,
      categoryId: d.type === "transfer" ? null : d.categoryId!,
      amount: d.amount.toFixed(2),
      occurredAt,
      merchant: d.merchant || null,
      note: d.note || null,
      tags: d.tags ?? [],
    })
    .returning();

  if (d.type === "expense" && d.categoryId) {
    await checkBudgetAlerts(user.id, d.categoryId, occurredAt).catch(() => {});
  }

  return NextResponse.json({ transaction: created }, { status: 201 });
}
