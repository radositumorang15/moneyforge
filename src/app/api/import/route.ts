import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import { getSessionUser, isMissingSchemaError } from "@/lib/auth";
import { MAX_IMPORT_ROWS } from "@/lib/csv-import";
import { normalizeTags } from "@/lib/planning-math";
import { getUserPeriodSettings } from "@/server/services/finance";
import { isSystemCategory } from "@/server/services/ownership";

/**
 * Impor CSV transaksi (FR-E2). Klien mengirim baris ternormalisasi dari
 * pratinjau; server memvalidasi ulang semuanya, menyelesaikan nama
 * dompet/kategori ke milik pengguna (membuat yang belum ada hanya bila
 * pengguna memilih), dan melewati duplikat
 * (hari + nominal + dompet + merchant + tipe sama).
 */
const rowSchema = z.object({
  rowNumber: z.number().int().min(1),
  dateISO: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Tanggal tidak valid"),
  amount: z.number().positive().max(1e15),
  type: z.enum(["income", "expense"]),
  categoryName: z.string().trim().max(60).nullable().optional(),
  walletName: z.string().trim().max(60).nullable().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  tags: z.array(z.string().max(60)).max(50).optional(),
});

const importSchema = z.object({
  rows: z.array(rowSchema).min(1).max(MAX_IMPORT_ROWS),
  createMissingCategories: z.boolean().default(false),
  createMissingWallets: z.boolean().default(false),
  defaultWalletId: z.string().uuid().nullable().optional(),
});

function dayInTimezone(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          `Data impor tidak valid (maksimal ${MAX_IMPORT_ROWS} baris)`,
      },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const settings = await getUserPeriodSettings(user.id);

  const [walletRows, categoryRows] = await Promise.all([
    sqlClient.query(
      `SELECT id, name FROM duitku.wallets
       WHERE user_id = $1::uuid AND archived_at IS NULL ORDER BY created_at ASC`,
      [user.id]
    ) as unknown as Promise<{ id: string; name: string }[]>,
    sqlClient.query(
      `SELECT id, name, type, archived_at AS "archivedAt" FROM duitku.categories
       WHERE user_id = $1::uuid ORDER BY created_at ASC`,
      [user.id]
    ) as unknown as Promise<
      { id: string; name: string; type: string; archivedAt: string | null }[]
    >,
  ]);

  const walletByName = new Map(
    walletRows.map((w) => [w.name.trim().toLowerCase(), String(w.id)])
  );
  const walletNameById = new Map(walletRows.map((w) => [String(w.id), w.name]));
  const categoryByKey = new Map<string, string>();
  for (const c of categoryRows) {
    if (isSystemCategory({ name: c.name, archivedAt: c.archivedAt })) continue;
    if (c.archivedAt) continue;
    categoryByKey.set(`${c.type}|${c.name.trim().toLowerCase()}`, String(c.id));
  }
  // Kategori cadangan per tipe bila baris tanpa kategori.
  const fallbackCategory = (type: string): string | null => {
    for (const [key, id] of categoryByKey) {
      if (key.startsWith(`${type}|`)) return id;
    }
    return null;
  };

  let defaultWalletId = d.defaultWalletId ?? null;
  if (defaultWalletId && !walletNameById.has(defaultWalletId)) {
    return NextResponse.json({ error: "Dompet bawaan tidak ditemukan" }, { status: 404 });
  }
  if (!defaultWalletId && walletRows.length > 0) {
    defaultWalletId = String(walletRows[0].id);
  }

  const errors: { rowNumber: number; error: string }[] = [];
  const createdCategories: string[] = [];
  const createdWallets: string[] = [];

  type Ready = {
    rowNumber: number;
    dateISO: string;
    amount: number;
    type: "income" | "expense";
    walletId: string;
    walletName: string;
    categoryId: string;
    merchant: string | null;
    note: string | null;
    tags: string[];
  };
  const ready: Ready[] = [];

  for (const row of d.rows) {
    // --- dompet
    let walletId: string | null = null;
    let walletName = "";
    if (row.walletName) {
      walletId = walletByName.get(row.walletName.trim().toLowerCase()) ?? null;
      walletName = row.walletName.trim();
      if (!walletId) {
        if (!d.createMissingWallets) {
          errors.push({
            rowNumber: row.rowNumber,
            error: `Dompet "${walletName}" tidak ditemukan (aktifkan "buat dompet yang belum ada" untuk membuatnya)`,
          });
          continue;
        }
        const inserted = (await sqlClient.query(
          `INSERT INTO duitku.wallets (user_id, type, name, opening_balance, include_in_total)
           VALUES ($1::uuid, 'other'::duitku.wallet_type, $2, 0, true)
           RETURNING id`,
          [user.id, walletName]
        )) as unknown as { id: string }[];
        walletId = String(inserted[0].id);
        walletByName.set(walletName.toLowerCase(), walletId);
        walletNameById.set(walletId, walletName);
        createdWallets.push(walletName);
      }
    } else {
      walletId = defaultWalletId;
      walletName = walletId ? walletNameById.get(walletId) ?? "" : "";
      if (!walletId) {
        errors.push({
          rowNumber: row.rowNumber,
          error: "Tidak ada dompet: isi kolom dompet atau buat dompet terlebih dahulu",
        });
        continue;
      }
    }

    // --- kategori
    let categoryId: string | null = null;
    if (row.categoryName) {
      const key = `${row.type}|${row.categoryName.trim().toLowerCase()}`;
      categoryId = categoryByKey.get(key) ?? null;
      if (!categoryId) {
        if (!d.createMissingCategories) {
          errors.push({
            rowNumber: row.rowNumber,
            error: `Kategori ${row.type === "income" ? "pemasukan" : "pengeluaran"} "${row.categoryName.trim()}" tidak ditemukan (aktifkan "buat kategori yang belum ada" untuk membuatnya)`,
          });
          continue;
        }
        try {
          const inserted = (await sqlClient.query(
            `INSERT INTO duitku.categories (user_id, type, name, icon, color)
             VALUES ($1::uuid, $2::duitku.txn_type, $3, 'Tag', '#E2541B')
             ON CONFLICT (user_id, type, name) DO UPDATE SET archived_at = NULL
             RETURNING id`,
            [user.id, row.type, row.categoryName.trim()]
          )) as unknown as { id: string }[];
          categoryId = String(inserted[0].id);
          categoryByKey.set(key, categoryId);
          createdCategories.push(row.categoryName.trim());
        } catch {
          errors.push({
            rowNumber: row.rowNumber,
            error: `Gagal membuat kategori "${row.categoryName.trim()}"`,
          });
          continue;
        }
      }
    } else {
      categoryId = fallbackCategory(row.type);
      if (!categoryId) {
        errors.push({
          rowNumber: row.rowNumber,
          error: `Tidak ada kategori ${row.type === "income" ? "pemasukan" : "pengeluaran"}; isi kolom kategori`,
        });
        continue;
      }
    }

    const tags = normalizeTags(row.tags ?? []);
    if (tags === null) {
      errors.push({ rowNumber: row.rowNumber, error: "Tag maksimal 10, masing-masing maksimal 30 karakter" });
      continue;
    }
    ready.push({
      rowNumber: row.rowNumber,
      dateISO: new Date(row.dateISO).toISOString(),
      amount: row.amount,
      type: row.type,
      walletId,
      walletName,
      categoryId,
      merchant: row.merchant?.trim() || null,
      note: row.note?.trim() || null,
      tags,
    });
  }

  // --- dedupe terhadap data lama + dalam batch
  const readyDays = ready.map((r) => r.dateISO).sort();
  const existing = ready.length
    ? ((await sqlClient.query(
        `SELECT t.type, t.amount, t.wallet_id AS "walletId",
                lower(coalesce(t.merchant, '')) AS merchant,
                to_char(t.occurred_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day
         FROM duitku.transactions t
         WHERE t.user_id = $1::uuid AND t.deleted_at IS NULL
           AND t.type IN ('income', 'expense')
           AND t.occurred_at >= ($3::timestamptz - interval '2 days')
           AND t.occurred_at <= ($4::timestamptz + interval '2 days')`,
        [user.id, settings.timezone, readyDays[0], readyDays[readyDays.length - 1]]
      )) as unknown as Record<string, unknown>[])
    : [];
  const seen = new Set(
    existing.map(
      (r) =>
        `${r.day}|${Number(r.amount).toFixed(2)}|${r.walletId}|${r.merchant}|${r.type}`
    )
  );

  const toInsert: Ready[] = [];
  const skippedDuplicates: number[] = [];
  for (const row of ready) {
    const key = [
      dayInTimezone(row.dateISO, settings.timezone),
      row.amount.toFixed(2),
      row.walletId,
      (row.merchant ?? "").trim().toLowerCase(),
      row.type,
    ].join("|");
    if (seen.has(key)) {
      skippedDuplicates.push(row.rowNumber);
      continue;
    }
    seen.add(key);
    toInsert.push(row);
  }

  let insertedCount = 0;
  if (toInsert.length > 0) {
    // Sisip per potongan 200 baris dalam satu statement per potongan.
    for (let start = 0; start < toInsert.length; start += 200) {
      const chunk = toInsert.slice(start, start + 200);
      const params: unknown[] = [user.id];
      const values: string[] = [];
      for (const row of chunk) {
        params.push(
          row.type,
          row.walletId,
          row.categoryId,
          row.amount.toFixed(2),
          row.dateISO,
          row.merchant,
          row.note,
          row.tags
        );
        const b = params.length - 7;
        values.push(
          `($1::uuid, $${b}::duitku.txn_type, $${b + 1}::uuid, $${b + 2}::uuid, ` +
            `$${b + 3}::numeric, $${b + 4}::timestamptz, $${b + 5}, $${b + 6}, $${b + 7}::text[])`
        );
      }
      try {
        const inserted = (await sqlClient.query(
          `INSERT INTO duitku.transactions
             (user_id, type, wallet_id, category_id, amount, occurred_at, merchant, note, tags)
           VALUES ${values.join(", ")}
           RETURNING id`,
          params
        )) as unknown as { id: string }[];
        insertedCount += inserted.length;
      } catch (err) {
        if (isMissingSchemaError(err)) throw err;
        for (const row of chunk) {
          errors.push({ rowNumber: row.rowNumber, error: "Gagal menyimpan baris ini ke database" });
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    inserted: insertedCount,
    skippedDuplicates,
    errors,
    createdCategories,
    createdWallets,
  });
}
