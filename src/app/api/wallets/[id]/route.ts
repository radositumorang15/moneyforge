import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { wallets, transactions, categories } from "@/db/schema";
import { getSessionUser, isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";

const patchSchema = z.object({
  name: z.string().trim().min(1, "Nama dompet wajib diisi").max(60).optional(),
  type: z.enum(["cash", "bank", "ewallet", "credit_card", "other"]).optional(),
  includeInTotal: z.boolean().optional(),
  cardLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "4 digit terakhir kartu harus tepat 4 angka")
    .nullable()
    .optional(),
  accountNumber: z
    .string()
    .trim()
    .max(34, "Nomor rekening maksimal 34 karakter")
    .regex(
      /^[0-9A-Za-z .-]*$/,
      "Nomor rekening hanya boleh berisi huruf, angka, spasi, titik, dan tanda hubung"
    )
    .nullable()
    .optional(),
  creditLimit: z.number().nullable().optional(),
  statementDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
  reconcileBalance: z.number().finite().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }
  const d = parsed.data;

  // Pastikan dompet milik user (isolasi per user) sebelum mengubah apa pun.
  const all = await getWalletsWithBalances(user.id, true);
  const target = all.find((w) => w.id === id);
  if (!target) return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });

  const updateFields: Partial<typeof wallets.$inferInsert> = {};
  if (d.name !== undefined) updateFields.name = d.name;
  if (d.type !== undefined) updateFields.type = d.type;
  if (d.includeInTotal !== undefined) updateFields.includeInTotal = d.includeInTotal;
  if (d.cardLast4 !== undefined) updateFields.cardLast4 = d.cardLast4;
  if (d.accountNumber !== undefined) {
    updateFields.accountNumber = d.accountNumber?.trim() ? d.accountNumber.trim() : null;
  }
  if (d.creditLimit !== undefined) {
    updateFields.creditLimit = d.creditLimit != null ? d.creditLimit.toFixed(2) : null;
  }
  if (d.statementDay !== undefined) updateFields.statementDay = d.statementDay;
  if (d.dueDay !== undefined) updateFields.dueDay = d.dueDay;
  if (d.color !== undefined) updateFields.color = d.color;

  try {
    if (Object.keys(updateFields).length > 0) {
      const updated = await db
        .update(wallets)
        .set(updateFields)
        .where(and(eq(wallets.id, id), eq(wallets.userId, user.id)))
        .returning({ id: wallets.id });
      if (updated.length === 0) {
        return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
      }
    }
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }

  // Rekonsiliasi saldo (FR-W5): catat selisih sebagai transaksi penyesuaian.
  if (d.reconcileBalance !== undefined) {
    const diff = d.reconcileBalance - target.balance;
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
        note: `Rekonsiliasi saldo dompet ${d.name ?? target.name}`,
      });
    }
  }

  const refreshed = await getWalletsWithBalances(user.id, true);
  const wallet = refreshed.find((w) => w.id === id) ?? null;
  return NextResponse.json({ ok: true, wallet });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
  }

  const updated = await db
    .update(wallets)
    .set({ archivedAt: new Date() })
    .where(and(eq(wallets.id, id), eq(wallets.userId, user.id)))
    .returning({ id: wallets.id });
  if (updated.length === 0) {
    return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
