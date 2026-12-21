import { and, eq } from "drizzle-orm";
import { db, sqlClient } from "@/db";
import { isMissingSchemaError } from "@/lib/auth";
import { wallets, categories } from "@/db/schema";

/**
 * Helper validasi kepemilikan ID relasi (Batch A keamanan).
 * Setiap ID yang dikirim klien (walletId, toWalletId, categoryId, dst.)
 * wajib milik user yang sedang login; ID milik user lain ditolak
 * seolah tidak ditemukan (404) agar tidak membocorkan keberadaannya.
 */

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Nama kategori sistem untuk transaksi penyesuaian rekonsiliasi. */
export const ADJUSTMENT_CATEGORY_NAME = "Penyesuaian Saldo (Sistem)";

/**
 * Kategori sistem terarsip untuk arus kas modul lain (Batch B).
 * Keputusan konsisten: transaksi dompet dari investasi, kontribusi target
 * tabungan, dan pembayaran utang/piutang adalah perpindahan neraca
 * (balance-sheet), bukan konsumsi/penghasilan biasa — jadi memakai kategori
 * sistem terarsip ini dan dikecualikan dari anggaran, laporan
 * pemasukan/pengeluaran, dashboard, dan alert (sama seperti penyesuaian
 * rekonsiliasi), tetapi tetap mengubah saldo dompet dan tampil di daftar
 * transaksi. Tagihan tetap memakai kategori pengeluaran biasa.
 */
export const SYSTEM_CATEGORIES = {
  investmentExpense: { name: "Pembelian Investasi (Sistem)", icon: "TrendingUp", color: "#7A4DE8" },
  investmentIncome: { name: "Hasil Investasi (Sistem)", icon: "TrendingUp", color: "#7A4DE8" },
  goalSaving: { name: "Tabungan Target (Sistem)", icon: "PiggyBank", color: "#1E9E5A" },
  debtPayment: { name: "Pembayaran Utang (Sistem)", icon: "Scale", color: "#F5A524" },
  receivableIncome: { name: "Penerimaan Piutang (Sistem)", icon: "Scale", color: "#1E9E5A" },
} as const;

export const SYSTEM_CATEGORY_NAMES: string[] = [
  ADJUSTMENT_CATEGORY_NAME,
  ...Object.values(SYSTEM_CATEGORIES).map((c) => c.name),
];

export function isSystemCategory(cat: {
  name: string;
  archivedAt: Date | string | null;
}): boolean {
  return cat.archivedAt != null && SYSTEM_CATEGORY_NAMES.includes(cat.name);
}

/** Label tampil kategori sistem tanpa sufiks "(Sistem)". */
export function systemCategoryLabel(name: string): string {
  return name.replace(/ \(Sistem\)$/, "");
}
/** Tag penanda penyesuaian (cadangan pra-migrasi kolom is_adjustment). */
export const ADJUSTMENT_TAG = "penyesuaian-saldo";

export function isAdjustmentCategory(cat: {
  name: string;
  archivedAt: Date | string | null;
}): boolean {
  return cat.name === ADJUSTMENT_CATEGORY_NAME && cat.archivedAt != null;
}

export async function getOwnedWallet(userId: string, walletId: string) {
  const [row] = await db
    .select({ id: wallets.id, name: wallets.name })
    .from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function getOwnedCategory(userId: string, categoryId: string) {
  const [row] = await db
    .select({
      id: categories.id,
      name: categories.name,
      type: categories.type,
      icon: categories.icon,
      color: categories.color,
      parentId: categories.parentId,
      archivedAt: categories.archivedAt,
    })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Ambil (atau buat) kategori sistem penyesuaian untuk tipe tertentu.
 * Kategori dibuat terarsip agar tidak muncul di pilihan kategori pengguna.
 * Mengembalikan null bila nama tersebut sudah dipakai kategori aktif milik
 * pengguna sendiri (unik user+tipe+nama) — penyesuaian tetap ditandai
 * lewat kolom is_adjustment / tag.
 */
export async function getOrCreateSystemCategory(
  userId: string,
  type: "income" | "expense",
  def: { name: string; icon: string; color: string }
): Promise<string | null> {
  const existing = await db
    .select({
      id: categories.id,
      name: categories.name,
      archivedAt: categories.archivedAt,
    })
    .from(categories)
    .where(
      and(
        eq(categories.userId, userId),
        eq(categories.type, type),
        eq(categories.name, def.name)
      )
    )
    .limit(1);
  if (existing.length > 0) {
    return existing[0].archivedAt != null ? existing[0].id : null;
  }
  try {
    const [created] = await db
      .insert(categories)
      .values({
        userId,
        type,
        name: def.name,
        icon: def.icon,
        color: def.color,
        archivedAt: new Date(),
      })
      .returning({ id: categories.id });
    return created.id;
  } catch {
    return null;
  }
}

/**
 * Syarat SQL (alias transaksi `t`) untuk mengecualikan penyesuaian
 * rekonsiliasi dari laporan/anggaran/dashboard/alert. Toleran pra-migrasi:
 * kolom is_adjustment dibaca lewat to_jsonb sehingga tidak error bila
 * kolom belum ada; penanda cadangan adalah kategori sistem terarsip
 * dan tag khusus.
 */
const SYSTEM_NAMES_SQL = SYSTEM_CATEGORY_NAMES.map(
  (n) => `'${n.replace(/'/g, "''")}'`
).join(", ");

/**
 * Mengecualikan penyesuaian rekonsiliasi DAN transaksi sistem modul lain
 * (investasi/tabungan/utang) dari agregat pemasukan/pengeluaran.
 * Nama export dipertahankan dari Batch A agar pemanggil lama tidak berubah.
 */
export const NOT_ADJUSTMENT_SQL = `
  AND COALESCE((to_jsonb(t)->>'is_adjustment')::boolean, false) = false
  AND NOT ('${ADJUSTMENT_TAG}' = ANY (t.tags))
  AND NOT EXISTS (
    SELECT 1 FROM duitku.categories c
    WHERE c.id = t.category_id
      AND c.user_id = t.user_id
      AND c.name IN (${SYSTEM_NAMES_SQL})
      AND c.archived_at IS NOT NULL
  )`;

/** True bila baris transaksi (dari query mentah) adalah penyesuaian. */
export function rowIsAdjustment(row: {
  is_adjustment?: unknown;
  tags?: unknown;
  category_name?: unknown;
  category_archived_at?: unknown;
}): boolean {
  if (row.is_adjustment === true || row.is_adjustment === "true") return true;
  if (Array.isArray(row.tags) && row.tags.includes(ADJUSTMENT_TAG)) return true;
  return (
    typeof row.category_name === "string" &&
    SYSTEM_CATEGORY_NAMES.includes(row.category_name) &&
    row.category_archived_at != null
  );
}


export async function getOrCreateAdjustmentCategory(
  userId: string,
  type: "income" | "expense"
): Promise<string | null> {
  return getOrCreateSystemCategory(userId, type, {
    name: ADJUSTMENT_CATEGORY_NAME,
    icon: "Scale",
    color: "#737378",
  });
}

export type TransactionLink = "investment" | "goal" | "debt" | null;

/**
 * Modul pemilik transaksi dompet tertaut (investasi/target/utang), bila ada.
 * Transaksi tertaut tidak boleh diubah/dihapus langsung agar saldo modul
 * dan dompet tidak desinkron. Toleran pra-migrasi (kolom tautan belum ada
 * -> dianggap tidak tertaut; kategori sistem tetap menjaga edit langsung).
 */
export async function getTransactionLink(
  userId: string,
  transactionId: string
): Promise<TransactionLink> {
  try {
    const rows = (await sqlClient.query(
      `SELECT
         EXISTS (SELECT 1 FROM duitku.investment_transactions it
                 WHERE it.wallet_transaction_id = $1::uuid AND it.user_id = $2::uuid
                   AND it.deleted_at IS NULL) AS investment,
         EXISTS (SELECT 1 FROM duitku.goal_contributions gc
                 WHERE gc.transaction_id = $1::uuid AND gc.user_id = $2::uuid) AS goal,
         EXISTS (SELECT 1 FROM duitku.debt_payments dp
                 WHERE dp.transaction_id = $1::uuid AND dp.user_id = $2::uuid) AS debt`,
      [transactionId, userId]
    )) as unknown as { investment: boolean; goal: boolean; debt: boolean }[];
    const r = rows[0];
    if (!r) return null;
    if (r.investment) return "investment";
    if (r.goal) return "goal";
    if (r.debt) return "debt";
    return null;
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export const TRANSACTION_LINK_MESSAGES: Record<Exclude<TransactionLink, null>, string> = {
  investment:
    "Transaksi ini tertaut ke modul investasi. Hapus transaksi investasinya di halaman Investasi agar saldo dompet ikut kembali.",
  goal:
    "Transaksi ini adalah kontribusi target tabungan dan tidak dapat diubah/dihapus langsung agar saldo target tetap sinkron.",
  debt:
    "Transaksi ini adalah pembayaran utang/piutang dan tidak dapat diubah/dihapus langsung agar sisa utang tetap sinkron.",
};
