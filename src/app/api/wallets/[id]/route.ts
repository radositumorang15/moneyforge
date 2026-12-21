import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { wallets, transactions, categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  includeInTotal: z.boolean().optional(),
  creditLimit: z.number().nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  reconcileBalance: z.number().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }

  // Handle balance reconciliation (FR-W5)
  if (parsed.data.reconcileBalance !== undefined) {
    const all = await getWalletsWithBalances(user.id);
    const target = all.find((w) => w.id === id);
    if (!target) return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });

    const diff = parsed.data.reconcileBalance - target.balance;
    if (Math.abs(diff) >= 0.01) {
      const txnType = diff > 0 ? "income" : "expense";
      const [fallbackCat] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.userId, user.id), eq(categories.type, txnType)))
        .limit(1);

      await db.insert(transactions).values({
        userId: user.id,
        type: txnType,
        walletId: id,
        categoryId: fallbackCat?.id ?? null,
        amount: Math.abs(diff).toFixed(2),
        occurredAt: new Date(),
        merchant: "Penyesuaian Saldo",
        note: `Rekonsiliasi saldo dompet ${target.name}`,
      });
    }
    return NextResponse.json({ ok: true });
  }

  const updateFields: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updateFields.name = parsed.data.name;
  if (parsed.data.includeInTotal !== undefined)
    updateFields.includeInTotal = parsed.data.includeInTotal;
  if (parsed.data.creditLimit !== undefined)
    updateFields.creditLimit =
      parsed.data.creditLimit != null ? parsed.data.creditLimit.toFixed(2) : null;
  if (parsed.data.dueDay !== undefined) updateFields.dueDay = parsed.data.dueDay;

  await db
    .update(wallets)
    .set(updateFields)
    .where(and(eq(wallets.id, id), eq(wallets.userId, user.id)));

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  await db
    .update(wallets)
    .set({ archivedAt: new Date() })
    .where(and(eq(wallets.id, id), eq(wallets.userId, user.id)));

  return NextResponse.json({ ok: true });
}
