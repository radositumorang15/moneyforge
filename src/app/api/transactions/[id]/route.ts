import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { transactions } from "@/db/schema";
import { getSessionUser, isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { checkBudgetAlerts } from "@/server/services/finance";
import {
  isUuid,
  getOwnedWallet,
  getOwnedCategory,
  isSystemCategory,
  getTransactionLink,
  TRANSACTION_LINK_MESSAGES,
  ADJUSTMENT_TAG,
  ADJUSTMENT_CATEGORY_NAME,
  SYSTEM_CATEGORY_NAMES,
} from "@/server/services/ownership";
import { normalizeTags } from "@/lib/planning-math";
import { validateSplits, replaceSplits, SplitValidationError } from "@/server/services/splits";
import { getSplitsMap } from "@/server/services/finance";
import { convertToBaseAmount, normalizeCurrencyCode } from "@/lib/money-math";
import { writeAuditLog } from "@/server/services/audit";

const updateSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]).optional(),
  amount: z.number().positive("Nominal harus lebih dari 0").optional(),
  categoryId: z.string().uuid().nullable().optional(),
  walletId: z.string().uuid().optional(),
  toWalletId: z.string().uuid().nullable().optional(),
  occurredAt: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Tanggal transaksi tidak valid")
    .optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  tags: z
    .array(z.string().max(60))
    .max(50)
    .transform((tags) => normalizeTags(tags))
    .refine((tags): tags is string[] => tags !== null, {
      message: "Tag maksimal 10, masing-masing maksimal 30 karakter",
    })
    .optional(),
  // splits: [] menghapus split; tidak dikirim = split lama dipertahankan
  // (tetapi divalidasi ulang terhadap nominal/tipe akhir).
  // FR-T8: bila currency+fxRate dikirim, amount = nominal mata uang asal
  // dan server mengonversinya; tanpa itu amount = mata uang utama.
  currency: z.string().trim().length(3).nullable().optional(),
  fxRate: z.number().positive("Kurs harus lebih dari 0").max(1_000_000_000).optional(),
  splits: z
    .array(
      z.object({
        categoryId: z.string().uuid(),
        amount: z.number().positive("Nominal split harus lebih dari 0"),
        note: z.string().trim().max(500).nullable().optional(),
      })
    )
    .max(20)
    .optional(),
  // Urungkan hapus (undo soft delete).
  restore: z.boolean().optional(),
});

type ExistingRow = {
  id: string;
  type: "income" | "expense" | "transfer";
  wallet_id: string;
  to_wallet_id: string | null;
  category_id: string | null;
  amount: string;
  occurred_at: string;
  is_adjustment: boolean;
  tags: string[] | null;
  category_name: string | null;
  category_archived_at: string | null;
  currency: string | null;
  original_amount: string | null;
  fx_rate: string | null;
};

async function getExisting(userId: string, id: string): Promise<ExistingRow | null> {
  const rows = (await sqlClient.query(
    `SELECT t.id, t.type, t.wallet_id, t.to_wallet_id, t.category_id,
            t.amount, t.occurred_at, t.tags,
            COALESCE((to_jsonb(t)->>'is_adjustment')::boolean, false) AS is_adjustment,
            c.name AS category_name, c.archived_at AS category_archived_at,
            to_jsonb(t)->>'currency' AS currency,
            to_jsonb(t)->>'original_amount' AS original_amount,
            to_jsonb(t)->>'fx_rate' AS fx_rate
     FROM duitku.transactions t
     LEFT JOIN duitku.categories c ON c.id = t.category_id AND c.user_id = t.user_id
     WHERE t.id = $1::uuid AND t.user_id = $2::uuid AND t.deleted_at IS NULL
     LIMIT 1`,
    [id, userId]
  )) as unknown as ExistingRow[];
  return rows[0] ?? null;
}

function rowIsAdjustmentRow(t: ExistingRow): boolean {
  return (
    t.is_adjustment === true ||
    (t.tags ?? []).includes(ADJUSTMENT_TAG) ||
    (t.category_name != null &&
      SYSTEM_CATEGORY_NAMES.includes(t.category_name) &&
      t.category_archived_at != null)
  );
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }
  const d = parsed.data;

  if (d.restore) {
    const restored = await db
      .update(transactions)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
      .returning({ id: transactions.id, deletedAt: transactions.deletedAt });
    if (restored.length === 0) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, restored: true });
  }

  const existing = await getExisting(user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }
  if (rowIsAdjustmentRow(existing)) {
    const link = await getTransactionLink(user.id, id);
    return NextResponse.json(
      {
        error: link
          ? TRANSACTION_LINK_MESSAGES[link]
          : "Transaksi sistem/penyesuaian saldo tidak dapat diubah langsung.",
      },
      { status: 400 }
    );
  }

  // Keadaan akhir setelah perubahan harus valid secara utuh.
  const finalType = d.type ?? existing.type;
  const finalWalletId = d.walletId ?? existing.wallet_id;
  let finalToWalletId =
    d.toWalletId !== undefined ? d.toWalletId : existing.to_wallet_id;
  let finalCategoryId =
    d.categoryId !== undefined ? d.categoryId : existing.category_id;

  if (finalType === "transfer") {
    if (!finalToWalletId) {
      return NextResponse.json({ error: "Dompet tujuan wajib dipilih" }, { status: 400 });
    }
    if (finalToWalletId === finalWalletId) {
      return NextResponse.json(
        { error: "Dompet asal dan tujuan harus berbeda" },
        { status: 400 }
      );
    }
    if (d.categoryId) {
      return NextResponse.json({ error: "Transfer tidak memakai kategori" }, { status: 400 });
    }
    finalCategoryId = null;
  } else {
    if (!finalCategoryId) {
      return NextResponse.json({ error: "Kategori wajib dipilih" }, { status: 400 });
    }
    if (d.toWalletId) {
      return NextResponse.json(
        { error: "Dompet tujuan hanya untuk transfer" },
        { status: 400 }
      );
    }
    finalToWalletId = null;
  }

  // Validasi kepemilikan semua ID relasi pada keadaan akhir.
  const wallet = await getOwnedWallet(user.id, finalWalletId);
  if (!wallet) {
    return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
  }
  if (finalType === "transfer") {
    const toWallet = await getOwnedWallet(user.id, finalToWalletId!);
    if (!toWallet) {
      return NextResponse.json({ error: "Dompet tujuan tidak ditemukan" }, { status: 404 });
    }
  } else {
    const category = await getOwnedCategory(user.id, finalCategoryId!);
    if (!category) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
    }
    if (isSystemCategory(category)) {
      return NextResponse.json(
        { error: "Kategori sistem hanya dipakai otomatis oleh modul terkait" },
        { status: 400 }
      );
    }
    if (category.type !== finalType) {
      return NextResponse.json(
        {
          error:
            finalType === "income"
              ? "Kategori harus kategori pemasukan"
              : "Kategori harus kategori pengeluaran",
        },
        { status: 400 }
      );
    }
  }

  // Konversi mata uang asing (FR-T8) pada keadaan akhir.
  const baseCurrency = (user.currency || "IDR").trim().toUpperCase();
  const requestedCurrency =
    d.currency === undefined
      ? existing.currency?.trim() || baseCurrency
      : d.currency === null
        ? baseCurrency
        : normalizeCurrencyCode(d.currency);
  if (!requestedCurrency) {
    return NextResponse.json({ error: "Kode mata uang tidak valid (3 huruf, mis. USD)" }, { status: 400 });
  }
  const isForeign = requestedCurrency !== baseCurrency;
  const existingFx = existing.fx_rate != null ? Number(existing.fx_rate) : 1;
  const finalFxRate = isForeign ? d.fxRate ?? existingFx : 1;
  if (isForeign && !(finalFxRate > 0)) {
    return NextResponse.json(
      { error: `Kurs ${requestedCurrency} ke ${baseCurrency} wajib diisi untuk transaksi mata uang asing` },
      { status: 400 }
    );
  }
  // amount yang dikirim bersama currency/fxRate = nominal asal;
  // amount tanpa currency = nominal mata uang utama (perilaku lama).
  const amountIsOriginal = d.amount !== undefined && (d.currency !== undefined || d.fxRate !== undefined);
  const finalOriginalAmount = !isForeign
    ? null
    : amountIsOriginal
      ? d.amount!
      : d.amount !== undefined
        ? Math.round((d.amount / finalFxRate) * 100) / 100
        : existing.original_amount != null
          ? Number(existing.original_amount)
          : Math.round((Number(existing.amount) / finalFxRate) * 100) / 100;
  const finalAmount = !isForeign
    ? d.amount ?? Number(existing.amount)
    : amountIsOriginal
      ? convertToBaseAmount(d.amount!, finalFxRate)
      : d.amount ?? convertToBaseAmount(finalOriginalAmount!, finalFxRate);
  // Split akhir: yang dikirim, atau split lama bila tidak dikirim.
  let finalSplits: { categoryId: string; amount: number; note?: string | null }[] | null =
    d.splits !== undefined ? d.splits : null;
  if (finalSplits === null) {
    const existingSplits = (await getSplitsMap(user.id, [id])).get(id) ?? [];
    if (existingSplits.length > 0) {
      finalSplits = existingSplits.map((sp) => ({
        categoryId: sp.categoryId,
        amount: sp.amount,
        note: sp.note,
      }));
    }
  }
  if (finalSplits && finalSplits.length > 0) {
    try {
      finalSplits = await validateSplits(user.id, finalType, finalAmount, finalSplits);
    } catch (err) {
      if (err instanceof SplitValidationError) {
        return NextResponse.json(
          {
            error:
              d.splits === undefined
                ? `Transaksi ini punya split kategori: ${err.message} Sesuaikan split saat mengubah nominal/tipe.`
                : err.message,
          },
          { status: err.status }
        );
      }
      throw err;
    }
    // Kategori induk mengikuti split pertama.
    finalCategoryId = finalSplits[0].categoryId;
  } else if (finalType === "transfer") {
    finalSplits = [];
  }

  const updates: Partial<typeof transactions.$inferInsert> = {
    updatedAt: new Date(),
    type: finalType,
    walletId: finalWalletId,
    toWalletId: finalToWalletId,
    categoryId: finalCategoryId,
  };
  if (d.amount !== undefined || d.currency !== undefined || d.fxRate !== undefined) {
    updates.amount = finalAmount.toFixed(2);
    updates.currency = isForeign ? requestedCurrency : null;
    updates.originalAmount =
      finalOriginalAmount != null ? finalOriginalAmount.toFixed(2) : null;
    updates.fxRate = finalFxRate.toFixed(6);
  }
  if (d.occurredAt !== undefined) updates.occurredAt = new Date(d.occurredAt);
  if (d.merchant !== undefined) updates.merchant = d.merchant;
  if (d.note !== undefined) updates.note = d.note;
  if (d.tags !== undefined) {
    updates.tags = d.tags.filter((t) => t !== ADJUSTMENT_TAG);
  }

  let updated;
  try {
    updated = await db
    .update(transactions)
    .set(updates)
    .where(
      and(
        eq(transactions.id, id),
        eq(transactions.userId, user.id),
        isNull(transactions.deletedAt)
      )
    )
    .returning({ id: transactions.id });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
  if (updated.length === 0) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  if (finalSplits !== null) {
    try {
      await replaceSplits(user.id, id, finalSplits);
    } catch (err) {
      if (err instanceof SplitValidationError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  }

  await writeAuditLog({
    userId: user.id,
    action: "transaction.update",
    entity: "transaction",
    entityId: id,
    metadata: { type: finalType, amount: finalAmount, currency: requestedCurrency },
    req,
  });

  if (finalType === "expense" && finalCategoryId) {
    const occurredAt = updates.occurredAt ?? new Date(existing.occurred_at);
    await checkBudgetAlerts(user.id, finalCategoryId, occurredAt).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  const existing = await getExisting(user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }
  if (rowIsAdjustmentRow(existing)) {
    const link = await getTransactionLink(user.id, id);
    // Penyesuaian rekonsiliasi murni boleh dihapus (saldo kembali);
    // transaksi tertaut modul lain tidak, agar tidak desinkron.
    if (link) {
      return NextResponse.json(
        { error: TRANSACTION_LINK_MESSAGES[link] },
        { status: 400 }
      );
    }
    if (existing.category_name !== ADJUSTMENT_CATEGORY_NAME && !existing.is_adjustment) {
      return NextResponse.json(
        { error: "Transaksi sistem tidak dapat dihapus langsung." },
        { status: 400 }
      );
    }
  }

  const updated = await db
    .update(transactions)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(transactions.id, id),
        eq(transactions.userId, user.id),
        isNull(transactions.deletedAt)
      )
    )
    .returning({ id: transactions.id });
  if (updated.length === 0) {
    return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  }

  await writeAuditLog({
    userId: user.id,
    action: "transaction.delete",
    entity: "transaction",
    entityId: id,
    metadata: { type: existing.type, amount: Number(existing.amount) },
    req,
  });

  return NextResponse.json({ ok: true });
}
