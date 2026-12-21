import { sqlClient } from "@/db";
import { isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { getOwnedCategory, isSystemCategory } from "./ownership";
import { validateSplitAmounts } from "@/lib/money-math";

export type SplitInput = { categoryId: string; amount: number; note?: string | null };

export class SplitValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Validasi split terhadap nominal & tipe transaksi: minimal 2 baris,
 * tiap nominal > 0, kategori milik pengguna + tipe sama + bukan sistem,
 * dan jumlah split = nominal transaksi (toleransi 1 sen).
 */
export async function validateSplits(
  userId: string,
  type: "income" | "expense" | "transfer",
  amount: number,
  splits: SplitInput[]
): Promise<SplitInput[]> {
  if (type === "transfer") {
    throw new SplitValidationError("Transfer tidak dapat dipecah ke kategori");
  }
  if (splits.length < 2) {
    throw new SplitValidationError("Split membutuhkan minimal 2 kategori");
  }
  if (splits.length > 20) {
    throw new SplitValidationError("Split maksimal 20 kategori");
  }
  const pureCheck = validateSplitAmounts(amount, splits);
  if (!pureCheck.ok) throw new SplitValidationError(pureCheck.error);
  for (const sp of splits) {
    const category = await getOwnedCategory(userId, sp.categoryId);
    if (!category) {
      throw new SplitValidationError("Kategori split tidak ditemukan", 404);
    }
    if (isSystemCategory(category)) {
      throw new SplitValidationError("Kategori sistem tidak dapat dipakai untuk split");
    }
    if (category.type !== type) {
      throw new SplitValidationError(
        type === "income"
          ? "Kategori split harus kategori pemasukan"
          : "Kategori split harus kategori pengeluaran"
      );
    }
  }
  return splits;
}

/**
 * Ganti seluruh split satu transaksi (hapus lama + sisip baru) dalam
 * satu statement. splits kosong = hapus split (kembali satu kategori).
 * Pra-migrasi + splits tidak kosong -> SplitValidationError 503 jelas.
 */
export async function replaceSplits(
  userId: string,
  transactionId: string,
  splits: SplitInput[]
): Promise<void> {
  try {
    if (splits.length === 0) {
      await sqlClient.query(
        `DELETE FROM duitku.transaction_splits
         WHERE transaction_id = $1::uuid AND user_id = $2::uuid`,
        [transactionId, userId]
      );
      return;
    }
    const values: string[] = [];
    const params: unknown[] = [userId, transactionId];
    for (const sp of splits) {
      params.push(sp.categoryId, sp.amount.toFixed(2), sp.note?.trim().slice(0, 500) || null);
      const base = params.length - 2;
      values.push(`($1::uuid, $2::uuid, $${base}::uuid, $${base + 1}::numeric, $${base + 2})`);
    }
    await sqlClient.query(
      `WITH del AS (
         DELETE FROM duitku.transaction_splits
         WHERE transaction_id = $2::uuid AND user_id = $1::uuid
       )
       INSERT INTO duitku.transaction_splits
         (user_id, transaction_id, category_id, amount, note)
       VALUES ${values.join(", ")}`,
      params
    );
  } catch (err) {
    if (isMissingSchemaError(err)) {
      if (splits.length === 0) return; // belum ada tabel = belum ada split
      throw new SplitValidationError(MIGRATION_REQUIRED_MESSAGE, 503);
    }
    throw err;
  }
}
