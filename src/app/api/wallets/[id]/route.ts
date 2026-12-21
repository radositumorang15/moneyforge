import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { wallets, transactions } from "@/db/schema";
import { getSessionUser, isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";
import {
  getOrCreateAdjustmentCategory,
  ADJUSTMENT_TAG,
} from "@/server/services/ownership";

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
  creditLimit: z.number().nonnegative("Limit kartu kredit tidak boleh negatif").nullable().optional(),
  statementDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
  reconcileBalance: z.number().finite().optional(),
  archived: z.boolean().optional(),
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
  if (d.archived !== undefined) updateFields.archivedAt = d.archived ? new Date() : null;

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

  // Rekonsiliasi saldo (FR-W5): selisih dicatat sebagai transaksi
  // penyesuaian terpisah (kategori sistem terarsip + is_adjustment) agar
  // saldo dompet berubah tanpa mengotori laporan/anggaran/dashboard/alert.
  if (d.reconcileBalance !== undefined) {
    const diff = d.reconcileBalance - target.balance;
    if (Math.abs(diff) >= 0.01) {
      const txnType: "income" | "expense" = diff > 0 ? "income" : "expense";
      const systemCategoryId = await getOrCreateAdjustmentCategory(user.id, txnType);
      const values = {
        userId: user.id,
        type: txnType,
        walletId: id,
        categoryId: systemCategoryId,
        amount: Math.abs(diff).toFixed(2),
        occurredAt: new Date(),
        merchant: "Penyesuaian Saldo",
        note: `Rekonsiliasi saldo dompet ${d.name ?? target.name}`,
        tags: [ADJUSTMENT_TAG],
        isAdjustment: true,
      };
      try {
        await db.insert(transactions).values(values);
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        // Pra-migrasi: tanpa kolom is_adjustment; penanda kategori sistem
        // + tag tetap membuat penyesuaian dikecualikan dari laporan.
        await sqlClient.query(
          `INSERT INTO duitku.transactions
             (user_id, type, wallet_id, category_id, amount, occurred_at,
              merchant, note, tags)
           VALUES ($1::uuid, $2::duitku.txn_type, $3::uuid, $4::uuid,
                   $5::numeric, $6::timestamptz, $7, $8, ARRAY[$9]::text[])`,
          [
            values.userId, values.type, values.walletId, values.categoryId,
            values.amount, values.occurredAt.toISOString(), values.merchant,
            values.note, ADJUSTMENT_TAG,
          ]
        );
      }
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
