import { NextResponse } from "next/server";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { transactions } from "@/db/schema";
import { getSessionUser, isMissingSchemaError } from "@/lib/auth";
import { checkBudgetAlerts, getSplitsMap } from "@/server/services/finance";
import { validateSplits, replaceSplits, SplitValidationError } from "@/server/services/splits";
import {
  isUuid,
  getOwnedWallet,
  getOwnedCategory,
  isAdjustmentCategory,
  isSystemCategory,
  systemCategoryLabel,
  ADJUSTMENT_TAG,
} from "@/server/services/ownership";
import { normalizeTags } from "@/lib/planning-math";
import { convertToBaseAmount, normalizeCurrencyCode } from "@/lib/money-math";
import { writeAuditLog } from "@/server/services/audit";

const PAGE_LIMIT_DEFAULT = 50;
// Penyesuaian rekonsiliasi tidak dihitung sebagai pemasukan/pengeluaran.
const NOT_ADJ = `COALESCE((to_jsonb(t)->>'is_adjustment')::boolean, false) = false
  AND NOT ('penyesuaian-saldo' = ANY (t.tags))
  AND NOT EXISTS (
    SELECT 1 FROM duitku.categories ac
    WHERE ac.id = t.category_id AND ac.user_id = t.user_id
      AND ac.name IN ('Penyesuaian Saldo (Sistem)', 'Pembelian Investasi (Sistem)', 'Hasil Investasi (Sistem)', 'Tabungan Target (Sistem)', 'Pembayaran Utang (Sistem)', 'Penerimaan Piutang (Sistem)') AND ac.archived_at IS NOT NULL
  )`;
const PAGE_LIMIT_MAX = 100;

let splitsTableCache: { ok: boolean; at: number } | null = null;
async function splitsTableExists(): Promise<boolean> {
  if (splitsTableCache && Date.now() - splitsTableCache.at < 60_000) {
    return splitsTableCache.ok;
  }
  try {
    const rows = (await sqlClient.query(
      `SELECT to_regclass('duitku.transaction_splits') IS NOT NULL AS ok`
    )) as unknown as { ok: boolean }[];
    splitsTableCache = { ok: Boolean(rows[0]?.ok), at: Date.now() };
  } catch {
    splitsTableCache = { ok: false, at: Date.now() };
  }
  return splitsTableCache.ok;
}

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const walletId = searchParams.get("walletId");
  const categoryId = searchParams.get("categoryId");
  const q = searchParams.get("q")?.trim() ?? "";
  const tag = searchParams.get("tag")?.trim() ?? "";
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const sort = searchParams.get("sort") ?? "newest";

  // Validasi query: parameter tidak valid -> 400, bukan 500.
  if (type && !["income", "expense", "transfer"].includes(type)) {
    return badRequest("Parameter type harus income, expense, atau transfer");
  }
  if (walletId && !isUuid(walletId)) return badRequest("Parameter walletId tidak valid");
  if (categoryId && !isUuid(categoryId)) {
    return badRequest("Parameter categoryId tidak valid");
  }
  if (!["newest", "oldest", "amount_desc", "amount_asc"].includes(sort)) {
    return badRequest("Parameter sort tidak valid");
  }
  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;
  if (fromDate && Number.isNaN(fromDate.getTime())) {
    return badRequest("Parameter from bukan tanggal yang valid");
  }
  if (toDate && Number.isNaN(toDate.getTime())) {
    return badRequest("Parameter to bukan tanggal yang valid");
  }
  if (fromDate && toDate && fromDate > toDate) {
    return badRequest("Rentang tanggal tidak valid: from melewati to");
  }

  const limitRaw = searchParams.get("limit");
  const offsetRaw = searchParams.get("offset");
  const limit = limitRaw === null ? PAGE_LIMIT_DEFAULT : Number(limitRaw);
  const offset = offsetRaw === null ? 0 : Number(offsetRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_LIMIT_MAX) {
    return badRequest(`Parameter limit harus bilangan bulat 1-${PAGE_LIMIT_MAX}`);
  }
  if (!Number.isInteger(offset) || offset < 0) {
    return badRequest("Parameter offset harus bilangan bulat >= 0");
  }

  // Semua filter diterapkan di SQL sebelum LIMIT agar pencarian menjangkau
  // seluruh riwayat, bukan hanya 200 baris terbaru.
  const conditions: string[] = ["t.user_id = $1::uuid", "t.deleted_at IS NULL"];
  const params: unknown[] = [user.id];
  const addParam = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (type) conditions.push(`t.type = ${addParam(type)}::duitku.txn_type`);
  if (walletId) {
    // Filter dompet mencakup transfer masuk (to_wallet_id) juga.
    const p = addParam(walletId);
    conditions.push(`(t.wallet_id = ${p}::uuid OR t.to_wallet_id = ${p}::uuid)`);
  }
  if (categoryId) {
    const p = addParam(categoryId);
    const splitClause = (await splitsTableExists())
      ? ` OR EXISTS (
           SELECT 1 FROM duitku.transaction_splits sp
           WHERE sp.transaction_id = t.id AND sp.user_id = t.user_id
             AND (sp.category_id = ${p}::uuid OR sp.category_id IN (
               SELECT id FROM duitku.categories WHERE parent_id = ${p}::uuid AND user_id = t.user_id)))`
      : "";
    conditions.push(
      `(t.category_id = ${p}::uuid OR t.category_id IN (
         SELECT id FROM duitku.categories WHERE parent_id = ${p}::uuid AND user_id = t.user_id)${splitClause})`
    );
  }
  if (fromDate) conditions.push(`t.occurred_at >= ${addParam(fromDate.toISOString())}::timestamptz`);
  if (toDate) conditions.push(`t.occurred_at <= ${addParam(toDate.toISOString())}::timestamptz`);
  if (tag) {
    conditions.push(
      `EXISTS (SELECT 1 FROM unnest(t.tags) AS tg WHERE lower(tg) = lower(${addParam(tag)}))`
    );
  }
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    const p = addParam(like);
    conditions.push(`(
      t.merchant ILIKE ${p} ESCAPE '\\'
      OR t.note ILIKE ${p} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM duitku.categories c
        WHERE c.id = t.category_id AND c.user_id = t.user_id AND c.name ILIKE ${p} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1 FROM duitku.wallets w
        WHERE (w.id = t.wallet_id OR w.id = t.to_wallet_id)
          AND w.user_id = t.user_id AND w.name ILIKE ${p} ESCAPE '\\'
      )
      OR EXISTS (SELECT 1 FROM unnest(t.tags) AS tg WHERE tg ILIKE ${p} ESCAPE '\\')
    )`);
  }

  const whereSql = conditions.join(" AND ");
  const orderSql =
    sort === "oldest"
      ? "t.occurred_at ASC, t.created_at ASC"
      : sort === "amount_desc"
        ? "t.amount DESC, t.occurred_at DESC"
        : sort === "amount_asc"
          ? "t.amount ASC, t.occurred_at DESC"
          : "t.occurred_at DESC, t.created_at DESC";

  type Row = {
    id: string;
    type: "income" | "expense" | "transfer";
    amount: string;
    wallet_id: string;
    wallet_name: string | null;
    to_wallet_id: string | null;
    to_wallet_name: string | null;
    category_id: string | null;
    category_name: string | null;
    category_icon: string | null;
    category_color: string | null;
    category_archived_at: string | null;
    occurred_at: string;
    merchant: string | null;
    note: string | null;
    tags: string[] | null;
    is_adjustment: boolean | null;
    currency: string | null;
    original_amount: string | null;
    fx_rate: string | null;
  };

  const rows = (await sqlClient.query(
    `SELECT
       t.id, t.type, t.amount,
       t.wallet_id, w.name AS wallet_name,
       t.to_wallet_id, tw.name AS to_wallet_name,
       t.category_id, c.name AS category_name, c.icon AS category_icon,
       c.color AS category_color, c.archived_at AS category_archived_at,
       t.occurred_at, t.merchant, t.note, t.tags,
       COALESCE((to_jsonb(t)->>'is_adjustment')::boolean, false) AS is_adjustment,
       to_jsonb(t)->>'currency' AS currency,
       to_jsonb(t)->>'original_amount' AS original_amount,
       to_jsonb(t)->>'fx_rate' AS fx_rate
     FROM duitku.transactions t
     LEFT JOIN duitku.wallets w ON w.id = t.wallet_id AND w.user_id = t.user_id
     LEFT JOIN duitku.wallets tw ON tw.id = t.to_wallet_id AND tw.user_id = t.user_id
     LEFT JOIN duitku.categories c ON c.id = t.category_id AND c.user_id = t.user_id
     WHERE ${whereSql}
     ORDER BY ${orderSql}
     LIMIT ${addParam(limit)} OFFSET ${addParam(offset)}`,
    params
  )) as unknown as Row[];

  // Total keseluruhan hasil filter (bukan hanya halaman ini), dihitung
  // di SQL dengan filter yang sama sebelum paginasi.
  const aggParams = params.slice(0, -2);
  const agg = (await sqlClient.query(
    `SELECT count(*) AS total_count,
            COALESCE(sum(t.amount) FILTER (
              WHERE t.type = 'income' AND ${NOT_ADJ}
            ), 0) AS total_income,
            COALESCE(sum(t.amount) FILTER (
              WHERE t.type = 'expense' AND ${NOT_ADJ}
            ), 0) AS total_expense
     FROM duitku.transactions t
     WHERE ${whereSql}`,
    aggParams
  )) as unknown as { total_count: string; total_income: string; total_expense: string }[];
  const total = Number(agg[0]?.total_count ?? 0);
  const totalIncome = Number(agg[0]?.total_income ?? 0);
  const totalExpense = Number(agg[0]?.total_expense ?? 0);

  const formatted = rows.map((t) => {
    const isAdjustment =
      t.is_adjustment === true ||
      (t.tags ?? []).includes(ADJUSTMENT_TAG) ||
      (t.category_name != null &&
        isAdjustmentCategory({
          name: t.category_name,
          archivedAt: t.category_archived_at,
        }));
    const isSystem =
      t.category_name != null &&
      isSystemCategory({
        name: t.category_name,
        archivedAt: t.category_archived_at,
      });
    return {
      id: t.id,
      type: t.type,
      amount: Number(t.amount),
      walletId: t.wallet_id,
      walletName: t.wallet_name ?? "Dompet",
      toWalletId: t.to_wallet_id,
      toWalletName: t.to_wallet_name ?? null,
      categoryId: t.category_id,
      categoryName:
        t.type === "transfer"
          ? "Transfer"
          : isAdjustment
            ? "Penyesuaian Saldo"
            : isSystem && t.category_name
              ? systemCategoryLabel(t.category_name)
              : t.category_name ?? "Lainnya",
      categoryIcon:
        t.type === "transfer" ? "ArrowLeftRight" : isAdjustment ? "Scale" : t.category_icon ?? "Tag",
      categoryColor:
        t.type === "transfer" ? "#2F6FEB" : isAdjustment ? "#737378" : t.category_color ?? "#E2541B",
      occurredAt: new Date(t.occurred_at).toISOString(),
      merchant: t.merchant,
      note: t.note,
      tags: t.tags ?? [],
      // FR-T8: amount = mata uang utama; currency/originalAmount asal.
      currency: t.currency?.trim() || null,
      originalAmount: t.original_amount != null ? Number(t.original_amount) : null,
      fxRate: t.fx_rate != null ? Number(t.fx_rate) : 1,
      isAdjustment,
      isSystem,
    };
  });

  const splitsMap = await getSplitsMap(user.id, formatted.map((t) => t.id));
  let attachmentCounts = new Map<string, number>();
  if (formatted.length > 0) {
    try {
      const attRows = (await sqlClient.query(
        `SELECT transaction_id AS "transactionId", count(*)::int AS c
         FROM duitku.attachments
         WHERE user_id = $1::uuid AND transaction_id = ANY($2::uuid[])
         GROUP BY transaction_id`,
        [user.id, formatted.map((t) => t.id)]
      )) as unknown as { transactionId: string; c: number }[];
      attachmentCounts = new Map(attRows.map((r) => [String(r.transactionId), Number(r.c)]));
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
  }
  const withSplits = formatted.map((t) => ({
    ...t,
    splits: (splitsMap.get(t.id) ?? []).map((sp) => ({
      id: sp.id,
      categoryId: sp.categoryId,
      amount: sp.amount,
      note: sp.note,
    })),
    attachmentCount: attachmentCounts.get(t.id) ?? 0,
  }));

  return NextResponse.json({
    transactions: withSplits,
    total,
    limit,
    offset,
    hasMore: offset + withSplits.length < total,
    totalIncome,
    totalExpense,
  });
}

const createTxnSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  amount: z.number().positive("Nominal harus lebih dari 0"),
  walletId: z.string().uuid("Dompet wajib dipilih"),
  toWalletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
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
  // FR-T8 mata uang asing: amount = nominal mata uang asal bila currency
  // berbeda dari mata uang utama; server mengonversi amount x fxRate.
  currency: z.string().trim().length(3).optional(),
  fxRate: z.number().positive("Kurs harus lebih dari 0").max(1_000_000_000).optional(),
  // Kunci idempoten antrean offline PWA.
  clientId: z.string().trim().min(8).max(80).optional(),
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
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = createTxnSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0]?.message ?? "Data transaksi tidak valid");
  }

  const d = parsed.data;

  // Idempotensi antrean offline: kiriman ulang clientId yang sama
  // mengembalikan transaksi yang sudah ada, bukan membuat dobel.
  if (d.clientId) {
    try {
      const existingRows = (await sqlClient.query(
        `SELECT id, amount, type FROM duitku.transactions
         WHERE user_id = $1::uuid AND client_id = $2 AND deleted_at IS NULL
         LIMIT 1`,
        [user.id, d.clientId]
      )) as unknown as { id: string }[];
      if (existingRows.length > 0) {
        return NextResponse.json(
          { transaction: existingRows[0], deduplicated: true },
          { status: 200 }
        );
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
  }

  // Konversi mata uang asing (FR-T8). Split selalu dalam mata uang utama
  // dan harus berjumlah nominal terkonversi.
  const baseCurrency = (user.currency || "IDR").trim().toUpperCase();
  const txnCurrency = d.currency ? normalizeCurrencyCode(d.currency) : baseCurrency;
  if (!txnCurrency) return badRequest("Kode mata uang tidak valid (3 huruf, mis. USD)");
  const isForeign = txnCurrency !== baseCurrency;
  if (isForeign && !(d.fxRate && d.fxRate > 0)) {
    return badRequest(
      `Kurs ${txnCurrency} ke ${baseCurrency} wajib diisi untuk transaksi mata uang asing`
    );
  }
  const fxRate = isForeign ? d.fxRate! : 1;
  const baseAmount = isForeign ? convertToBaseAmount(d.amount, fxRate) : d.amount;
  if (!(baseAmount > 0)) return badRequest("Nominal hasil konversi harus lebih dari 0");

  if (d.type === "transfer") {
    if (!d.toWalletId) return badRequest("Dompet tujuan wajib dipilih");
    if (d.toWalletId === d.walletId) {
      return badRequest("Dompet asal dan tujuan harus berbeda");
    }
    if (d.categoryId) return badRequest("Transfer tidak memakai kategori");
  } else {
    if (!d.categoryId && !(d.splits && d.splits.length > 0)) {
      return badRequest("Kategori wajib dipilih");
    }
    if (d.toWalletId) return badRequest("Dompet tujuan hanya untuk transfer");
  }
  let validatedSplits: { categoryId: string; amount: number; note?: string | null }[] = [];
  if (d.splits && d.splits.length > 0) {
    try {
      validatedSplits = await validateSplits(user.id, d.type, baseAmount, d.splits);
    } catch (err) {
      if (err instanceof SplitValidationError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  }

  // Validasi kepemilikan semua ID relasi.
  const wallet = await getOwnedWallet(user.id, d.walletId);
  if (!wallet) {
    return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
  }
  if (d.type === "transfer") {
    const toWallet = await getOwnedWallet(user.id, d.toWalletId!);
    if (!toWallet) {
      return NextResponse.json({ error: "Dompet tujuan tidak ditemukan" }, { status: 404 });
    }
  } else if (d.categoryId) {
    const category = await getOwnedCategory(user.id, d.categoryId);
    if (!category) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
    }
    if (isSystemCategory(category)) {
      return badRequest(
        "Kategori sistem hanya dipakai otomatis oleh modul terkait (rekonsiliasi/investasi/tabungan/utang)"
      );
    }
    if (category.type !== d.type) {
      return badRequest(
        d.type === "income"
          ? "Kategori harus kategori pemasukan"
          : "Kategori harus kategori pengeluaran"
      );
    }
  }

  const occurredAt = d.occurredAt ? new Date(d.occurredAt) : new Date();
  const values = {
    userId: user.id,
    type: d.type,
    walletId: d.walletId,
    toWalletId: d.type === "transfer" ? d.toWalletId! : null,
    // Kategori induk = kategori split pertama bila dipecah (tampilan daftar);
    // agregat kategori menghitung per split.
    categoryId:
      d.type === "transfer" ? null : d.categoryId ?? validatedSplits[0]?.categoryId ?? null,
    amount: baseAmount.toFixed(2),
    currency: isForeign ? txnCurrency : null,
    originalAmount: isForeign ? d.amount.toFixed(2) : null,
    fxRate: fxRate.toFixed(6),
    clientId: d.clientId ?? null,
    occurredAt,
    merchant: d.merchant || null,
    note: d.note || null,
    tags: (d.tags ?? []).filter((t) => t !== ADJUSTMENT_TAG),
  };

  let created;
  try {
    [created] = await db.insert(transactions).values(values).returning();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    if (isForeign || d.clientId) {
      return NextResponse.json(
        {
          error:
            "Transaksi mata uang asing/antrean offline membutuhkan migrasi database terbaru. Jalankan `npx tsx src/db/migrate.ts` lalu coba lagi.",
        },
        { status: 503 }
      );
    }
    // Pra-migrasi: insert tanpa kolom is_adjustment.
    const tagPlaceholders = values.tags.map((_, i) => `$${10 + i}`).join(", ");
    const rows = await sqlClient.query(
      `INSERT INTO duitku.transactions
         (user_id, type, wallet_id, to_wallet_id, category_id, amount,
          occurred_at, merchant, note, tags)
       VALUES ($1::uuid, $2::duitku.txn_type, $3::uuid, $4::uuid, $5::uuid,
               $6::numeric, $7::timestamptz, $8, $9,
               ${values.tags.length ? `ARRAY[${tagPlaceholders}]::text[]` : `'{}'::text[]`})
       RETURNING id, user_id, type, wallet_id, to_wallet_id, category_id,
                 amount, occurred_at, merchant, note, tags, deleted_at,
                 created_at, updated_at`,
      [
        values.userId, values.type, values.walletId, values.toWalletId,
        values.categoryId, values.amount, values.occurredAt.toISOString(),
        values.merchant, values.note, ...values.tags,
      ]
    );
    created = rows[0];
  }

  if (validatedSplits.length > 0) {
    try {
      await replaceSplits(user.id, String(created.id), validatedSplits);
    } catch (err) {
      // Jangan tinggalkan transaksi tanpa split yang diminta.
      await sqlClient
        .query(
          `UPDATE duitku.transactions SET deleted_at = now()
           WHERE id = $1::uuid AND user_id = $2::uuid`,
          [String(created.id), user.id]
        )
        .catch(() => {});
      if (err instanceof SplitValidationError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  }

  if (d.type === "expense") {
    const alertCats = validatedSplits.length
      ? validatedSplits.map((sp) => sp.categoryId)
      : d.categoryId
        ? [d.categoryId]
        : [];
    for (const catId of alertCats) {
      await checkBudgetAlerts(user.id, catId, occurredAt).catch(() => {});
    }
  }

  await writeAuditLog({
    userId: user.id,
    action: "transaction.create",
    entity: "transaction",
    entityId: String(created.id),
    metadata: {
      type: d.type,
      amount: baseAmount,
      currency: isForeign ? txnCurrency : baseCurrency,
      originalAmount: isForeign ? d.amount : null,
      fxRate,
    },
    req,
  });

  return NextResponse.json(
    { transaction: created, splits: validatedSplits },
    { status: 201 }
  );
}
