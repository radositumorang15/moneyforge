import { NextResponse } from "next/server";
import { and, eq, asc, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import {
  portfolios,
  assets,
  investmentTransactions,
  priceHistory,
  wallets,
  users,
} from "@/db/schema";
import {
  getOrCreateSystemCategory,
  SYSTEM_CATEGORIES,
} from "@/server/services/ownership";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { getInvestmentPositions } from "@/server/services/finance";
import {
  refreshAutoPrices,
  MigrationRequiredError,
  type CronSummary,
} from "@/server/services/cron-jobs";

const EPS = 1e-9;

async function getBaseCurrency(userId: string): Promise<string> {
  const [row] = await db
    .select({ currency: users.currency })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return (row?.currency ?? "IDR").trim() || "IDR";
}

/** Upsert riwayat harga harian (FR-I6); toleran pra-migrasi fx_rate. */
async function upsertPriceHistory(
  assetId: string,
  dateISO: string,
  price: number,
  fxRate: number,
  source: string
) {
  try {
    await db
      .insert(priceHistory)
      .values({
        assetId,
        priceDate: dateISO,
        closePrice: price.toFixed(10),
        source,
        fxRate: fxRate.toFixed(6),
      })
      .onConflictDoUpdate({
        target: [priceHistory.assetId, priceHistory.priceDate],
        set: { closePrice: price.toFixed(10), source, fxRate: fxRate.toFixed(6) },
      });
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    try {
      await sqlClient.query(
        `INSERT INTO duitku.price_history (asset_id, price_date, close_price, source)
         VALUES ($1::uuid, $2::date, $3::numeric, $4)
         ON CONFLICT (asset_id, price_date)
         DO UPDATE SET close_price = EXCLUDED.close_price, source = EXCLUDED.source`,
        [assetId, dateISO, price.toFixed(10), source]
      );
    } catch (fallbackErr) {
      // Tabel riwayat harga belum ada sama sekali (pra-migrasi): riwayat
      // bersifat pelengkap, jangan gagalkan penyimpanan harga dengan
      // error SQL mentah.
      if (!isMissingSchemaError(fallbackErr)) throw fallbackErr;
    }
  }
}

type HoldingTxn = {
  kind: string;
  quantity: string;
  executedAt: Date;
  createdAt: Date;
};

/**
 * Replay kepemilikan satu portofolio+aset secara kronologis.
 * Mengembalikan unit akhir, atau null bila ada penjualan yang melebihi
 * kepemilikan pada titik waktunya (oversell).
 */
function replayUnits(txns: HoldingTxn[]): number | null {
  let units = 0;
  for (const t of txns) {
    const qty = Number(t.quantity);
    if (t.kind === "buy") units += qty;
    else if (t.kind === "sell") {
      if (qty > units + EPS) return null;
      units = Math.max(0, units - qty);
    } else if (t.kind === "split") {
      if (qty > 0 && units > 0) units *= qty;
    }
  }
  return units;
}

async function loadHoldingTxns(userId: string, portfolioId: string, assetId: string) {
  return db
    .select({
      id: investmentTransactions.id,
      kind: investmentTransactions.kind,
      quantity: investmentTransactions.quantity,
      executedAt: investmentTransactions.executedAt,
      createdAt: investmentTransactions.createdAt,
    })
    .from(investmentTransactions)
    .where(
      and(
        eq(investmentTransactions.userId, userId),
        eq(investmentTransactions.portfolioId, portfolioId),
        eq(investmentTransactions.assetId, assetId),
        isNull(investmentTransactions.deletedAt)
      )
    )
    .orderBy(
      asc(investmentTransactions.executedAt),
      asc(investmentTransactions.createdAt)
    );
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await getInvestmentPositions(user.id);
  return NextResponse.json(data);
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_portfolio"),
    name: z.string().trim().min(1).max(60),
    broker: z.string().trim().max(60).optional(),
  }),
  z.object({
    action: z.literal("create_asset"),
    type: z.enum(["stock", "mutual_fund", "gold", "crypto", "bond", "deposit", "other"]),
    symbol: z.string().trim().min(1).max(20).toUpperCase(),
    name: z.string().trim().min(1).max(80),
    currency: z.enum(["IDR", "USD"]).default("IDR"),
    priceSource: z
      .enum(["manual", "auto", "coingecko", "broker", "exchange"])
      .default("manual"),
    lastPrice: z.number().positive("Harga harus lebih dari 0").optional(),
    fxRate: z.number().positive("Kurs harus lebih dari 0").optional(),
  }),
  z.object({
    action: z.literal("record_transaction"),
    portfolioId: z.string().uuid(),
    assetId: z.string().uuid(),
    kind: z.enum(["buy", "sell", "dividend", "split", "fee"]),
    quantity: z.number().nonnegative("Jumlah unit tidak boleh negatif"),
    price: z.number().nonnegative("Harga tidak boleh negatif"),
    fee: z.number().nonnegative("Biaya tidak boleh negatif").default(0),
    tax: z.number().nonnegative("Pajak tidak boleh negatif").default(0),
    fxRate: z.number().positive("Kurs harus lebih dari 0").optional(),
    sourceWalletId: z.string().uuid().nullable().optional(),
    executedAt: z
      .string()
      .refine((v) => {
        const dt = new Date(v);
        return (
          !Number.isNaN(dt.getTime()) &&
          dt.getFullYear() >= 1970 &&
          dt.getTime() <= Date.now() + 24 * 60 * 60 * 1000
        );
      }, "Tanggal transaksi tidak valid atau berada di masa depan")
      .optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("update_price"),
    assetId: z.string().uuid(),
    price: z.number().positive("Harga harus lebih dari 0"),
    fxRate: z.number().positive("Kurs harus lebih dari 0").optional(),
  }),
  z.object({
    action: z.literal("refresh_prices"),
  }),
  z.object({
    action: z.literal("delete_transaction"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("update_portfolio"),
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(60),
    broker: z.string().trim().max(60).nullable().optional(),
  }),
  z.object({
    action: z.literal("delete_portfolio"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("update_asset"),
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    symbol: z.string().trim().min(1).max(20).toUpperCase(),
    type: z.enum(["stock", "mutual_fund", "gold", "crypto", "bond", "deposit", "other"]),
    currency: z.enum(["IDR", "USD"]),
    priceSource: z.enum(["manual", "auto", "coingecko", "broker", "exchange"]),
  }),
  z.object({
    action: z.literal("delete_asset"),
    id: z.string().uuid(),
  }),
]);

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;

  if (d.action === "create_portfolio") {
    const [created] = await db
      .insert(portfolios)
      .values({ userId: user.id, name: d.name, broker: d.broker || null })
      .returning();
    return NextResponse.json({ portfolio: created }, { status: 201 });
  }

  if (d.action === "create_asset") {
    const baseCurrency = await getBaseCurrency(user.id);
    const isForeign = d.currency !== baseCurrency;
    if (isForeign && d.lastPrice != null && d.fxRate == null) {
      return NextResponse.json(
        {
          error: `Kurs ${d.currency} ke ${baseCurrency} wajib diisi bila harga awal dicatat`,
        },
        { status: 400 }
      );
    }
    const fxRate = isForeign ? d.fxRate ?? 1 : 1;
    try {
      const [created] = await db
        .insert(assets)
        .values({
          userId: user.id,
          type: d.type,
          symbol: d.symbol,
          name: d.name,
          currency: d.currency,
          priceSource: d.priceSource,
          lastPrice: d.lastPrice != null ? d.lastPrice.toFixed(10) : null,
          lastFxRate: fxRate.toFixed(6),
          lastPriceAt: d.lastPrice != null ? new Date() : null,
        })
        .returning();
      if (d.lastPrice != null) {
        await upsertPriceHistory(
          created.id,
          new Date().toISOString().slice(0, 10),
          d.lastPrice,
          fxRate,
          "manual"
        ).catch(() => {});
      }
      return NextResponse.json({ asset: created }, { status: 201 });
    } catch (err) {
      if (isMissingSchemaError(err)) {
        if (isForeign && d.lastPrice != null) {
          return NextResponse.json(
            { error: MIGRATION_REQUIRED_MESSAGE },
            { status: 503 }
          );
        }
        // Pra-migrasi: insert tanpa kolom last_fx_rate.
        try {
          const rows = await sqlClient.query(
            `INSERT INTO duitku.assets
               (user_id, type, symbol, name, currency, price_source,
                last_price, last_price_at)
             VALUES ($1::uuid, $2::duitku.asset_type, $3, $4, $5, $6,
                     $7::numeric, $8::timestamptz)
             RETURNING id, user_id, type, symbol, name, currency,
                       price_source, last_price, last_price_at, created_at`,
            [
              user.id, d.type, d.symbol, d.name, d.currency, d.priceSource,
              d.lastPrice != null ? d.lastPrice.toFixed(10) : null,
              d.lastPrice != null ? new Date().toISOString() : null,
            ]
          );
          return NextResponse.json({ asset: rows[0] }, { status: 201 });
        } catch {
          return NextResponse.json(
            { error: "Aset dengan kode dan tipe ini sudah ada." },
            { status: 409 }
          );
        }
      }
      return NextResponse.json(
        { error: "Aset dengan kode dan tipe ini sudah ada." },
        { status: 409 }
      );
    }
  }

  if (d.action === "update_price") {
    const [ownedAsset] = await db
      .select({ id: assets.id, currency: assets.currency, symbol: assets.symbol })
      .from(assets)
      .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)))
      .limit(1);
    if (!ownedAsset) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
    }
    const baseCurrency = await getBaseCurrency(user.id);
    const assetCurrency = ownedAsset.currency.trim();
    const isForeign = assetCurrency !== baseCurrency;
    if (isForeign && d.fxRate == null) {
      return NextResponse.json(
        {
          error: `Kurs ${assetCurrency} ke ${baseCurrency} wajib diisi untuk aset ${ownedAsset.symbol}`,
        },
        { status: 400 }
      );
    }
    const fxRate = isForeign ? d.fxRate! : 1;
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    try {
      // Harga disimpan dalam mata uang aset; kurs disimpan terpisah agar
      // nilai pasar = unit x harga x kurs ke mata uang utama.
      await db
        .update(assets)
        .set({
          lastPrice: d.price.toFixed(10),
          lastFxRate: fxRate.toFixed(6),
          lastPriceAt: now,
        })
        .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)));
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (isForeign) {
        return NextResponse.json(
          { error: MIGRATION_REQUIRED_MESSAGE },
          { status: 503 }
        );
      }
      await sqlClient.query(
        `UPDATE duitku.assets SET last_price = $1::numeric, last_price_at = $2::timestamptz
         WHERE id = $3::uuid AND user_id = $4::uuid`,
        [d.price.toFixed(10), now.toISOString(), d.assetId, user.id]
      );
    }

    await upsertPriceHistory(d.assetId, today, d.price, fxRate, "manual");

    return NextResponse.json({ ok: true });
  }


  if (d.action === "refresh_prices") {
    // Perbarui harga otomatis milik pengguna ini sekarang (tanpa menunggu
    // cron). Kegagalan per aset dilaporkan, bukan menggagalkan semuanya.
    const summary: CronSummary = {
      users: 1, recurringCreated: 0, recurringSkipped: 0, billsNextCreated: 0,
      billReminders: 0, budgetAlerts: 0, budgetsCopied: 0, dcaReminders: 0,
      summaries: 0, stalePriceAlerts: 0, pricesUpdated: 0, priceErrors: [],
      fxUpdated: 0, emailsSent: 0, emailsSkipped: 0, emailsFailed: 0, errors: [],
    };
    try {
      await refreshAutoPrices(new Date(), summary, user.id);
    } catch (err) {
      if (err instanceof MigrationRequiredError || isMissingSchemaError(err)) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      throw err;
    }
    return NextResponse.json({
      ok: true,
      pricesUpdated: summary.pricesUpdated,
      fxUpdated: summary.fxUpdated,
      priceErrors: summary.priceErrors,
    });
  }

  if (d.action === "record_transaction") {
    const executedAt = d.executedAt ? new Date(d.executedAt) : new Date();
    if (Number.isNaN(executedAt.getTime())) {
      return NextResponse.json({ error: "Tanggal transaksi tidak valid" }, { status: 400 });
    }
    // Jumlah & harga wajib > 0 untuk beli/jual/dividen.
    if (d.kind === "buy" || d.kind === "sell" || d.kind === "dividend") {
      if (!(d.quantity > 0)) {
        return NextResponse.json(
          { error: "Jumlah unit harus lebih dari 0" },
          { status: 400 }
        );
      }
      if (!(d.price > 0)) {
        return NextResponse.json(
          { error: "Harga per unit harus lebih dari 0" },
          { status: 400 }
        );
      }
    }
    if (d.kind === "split" && !(d.quantity > 0)) {
      return NextResponse.json(
        { error: "Rasio split harus lebih dari 0" },
        { status: 400 }
      );
    }
    if (d.kind === "fee" && d.fee + d.tax <= 0) {
      return NextResponse.json(
        { error: "Biaya/pajak harus lebih dari 0" },
        { status: 400 }
      );
    }

    const [ownedPortfolio] = await db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, d.portfolioId), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!ownedPortfolio) {
      return NextResponse.json({ error: "Portofolio tidak ditemukan" }, { status: 404 });
    }
    const [ownedAsset] = await db
      .select({ id: assets.id, symbol: assets.symbol, currency: assets.currency })
      .from(assets)
      .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)))
      .limit(1);
    if (!ownedAsset) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
    }
    if (d.kind !== "split" && !d.sourceWalletId) {
      return NextResponse.json(
        { error: "Dompet sumber/tujuan wajib dipilih agar arus kas investasi tercatat di dompet" },
        { status: 400 }
      );
    }
    if (d.sourceWalletId) {
      const [ownedWallet] = await db
        .select({ id: wallets.id })
        .from(wallets)
        .where(and(eq(wallets.id, d.sourceWalletId), eq(wallets.userId, user.id)))
        .limit(1);
      if (!ownedWallet) {
        return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
      }
    }

    const baseCurrency = await getBaseCurrency(user.id);
    const assetCurrency = ownedAsset.currency.trim();
    const isForeign = assetCurrency !== baseCurrency;
    if (isForeign && d.fxRate == null) {
      return NextResponse.json(
        {
          error: `Kurs ${assetCurrency} ke ${baseCurrency} wajib diisi untuk aset ${ownedAsset.symbol}`,
        },
        { status: 400 }
      );
    }
    const fxRate = isForeign ? d.fxRate! : 1;

    // Tolak oversell: replay kronologis termasuk transaksi baru ini
    // tidak boleh membuat kepemilikan negatif di titik mana pun.
    if (d.kind === "sell") {
      const existing = await loadHoldingTxns(user.id, d.portfolioId, d.assetId);
      const currentUnits = replayUnits(existing) ?? 0;
      const withNew = [
        ...existing,
        {
          kind: d.kind,
          quantity: String(d.quantity),
          executedAt,
          createdAt: new Date(),
        },
      ].sort(
        (a, b) =>
          a.executedAt.getTime() - b.executedAt.getTime() ||
          a.createdAt.getTime() - b.createdAt.getTime()
      );
      if (replayUnits(withNew) === null) {
        return NextResponse.json(
          {
            error: `Jumlah jual melebihi kepemilikan ${ownedAsset.symbol} di portofolio ini (kepemilikan saat ini ${currentUnits.toLocaleString("id-ID", { maximumFractionDigits: 10 })} unit). Periksa jumlah unit dan tanggal transaksi.`,
          },
          { status: 400 }
        );
      }
    }

    // Arus kas dompet (mata uang utama): beli/biaya keluar, jual/dividen
    // masuk. Bila biaya melebihi hasil jual/dividen, selisihnya dicatat
    // sebagai pengeluaran. Kategori sistem terarsip -> tidak masuk
    // anggaran/laporan biasa (lihat SYSTEM_CATEGORIES).
    const gross = d.quantity * d.price * fxRate;
    const cashflow =
      d.kind === "buy"
        ? -(gross + d.fee + d.tax)
        : d.kind === "sell" || d.kind === "dividend"
          ? gross - d.fee - d.tax
          : d.kind === "fee"
            ? -(d.fee + d.tax)
            : 0;
    const cashType = cashflow < 0 ? "expense" : "income";
    const systemCatId =
      cashflow !== 0
        ? await getOrCreateSystemCategory(
            user.id,
            cashType,
            cashType === "expense"
              ? SYSTEM_CATEGORIES.investmentExpense
              : SYSTEM_CATEGORIES.investmentIncome
          )
        : null;
    const label =
      d.kind === "buy"
        ? "Beli"
        : d.kind === "sell"
          ? "Jual"
          : d.kind === "dividend"
            ? "Dividen"
            : "Biaya investasi";

    // Atomik: transaksi dompet + transaksi investasi tertaut
    // (wallet_transaction_id) dalam satu statement.
    const runInsert = (withLink: boolean) =>
      sqlClient.query(
        `WITH txn AS (
           INSERT INTO duitku.transactions
             (user_id, type, wallet_id, category_id, amount, occurred_at, merchant, note)
           SELECT $1::uuid, $12::duitku.txn_type, $10::uuid, $13::uuid,
                  $14::numeric, $11::timestamptz, $15, $16
           WHERE $14::numeric > 0 AND $10::uuid IS NOT NULL
           RETURNING id
         ),
         inv AS (
           INSERT INTO duitku.investment_transactions
             (user_id, portfolio_id, asset_id, kind, quantity, price, fee, tax,
              fx_rate, source_wallet_id, executed_at, note${
                withLink ? ", wallet_transaction_id" : ""
              })
           SELECT $1::uuid, $2::uuid, $3::uuid, $4::duitku.invest_kind,
                  $5::numeric, $6::numeric, $7::numeric, $8::numeric,
                  $9::numeric, $10::uuid, $11::timestamptz, $17${
                    withLink ? ", (SELECT id FROM txn)" : ""
                  }
           RETURNING id, kind, quantity, price, fee, tax, fx_rate,
                     source_wallet_id, executed_at, note, created_at
         )
         SELECT (SELECT row_to_json(inv) FROM inv) AS inv,
                (SELECT id FROM txn) AS wallet_transaction_id`,
        [
          user.id,
          d.portfolioId,
          d.assetId,
          d.kind,
          d.quantity.toFixed(10),
          d.price.toFixed(10),
          d.fee.toFixed(2),
          d.tax.toFixed(2),
          fxRate.toFixed(6),
          d.sourceWalletId || null,
          executedAt.toISOString(),
          cashType,
          systemCatId,
          Math.abs(cashflow).toFixed(2),
          `${label} ${ownedAsset.symbol}`,
          d.note || "Otomatis dari modul investasi",
          d.note || null,
        ]
      );
    let insertRows: Record<string, unknown>[];
    try {
      insertRows = (await runInsert(true)) as unknown as Record<string, unknown>[];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      // Pra-migrasi: arus kas tetap tercatat, tautan belum tersimpan
      // (hapus investasi memakai pencocokan persis sebagai cadangan).
      insertRows = (await runInsert(false)) as unknown as Record<string, unknown>[];
    }
    const created = insertRows[0]?.inv as Record<string, unknown>;

    // Perbarui harga kini (mata uang aset) + kursnya bila beli/jual,
    // dan catat riwayat harga pada tanggal transaksi. Transaksi
    // backdated tidak menimpa harga kini yang lebih baru.
    if ((d.kind === "buy" || d.kind === "sell") && d.price > 0) {
      await upsertPriceHistory(
        d.assetId,
        executedAt.toISOString().slice(0, 10),
        d.price,
        fxRate,
        "transaction"
      ).catch(() => {});
      try {
        await sqlClient.query(
          `UPDATE duitku.assets
           SET last_price = $1::numeric,
               last_fx_rate = $2::numeric,
               last_price_at = $3::timestamptz
           WHERE id = $4::uuid AND user_id = $5::uuid
             AND (last_price_at IS NULL OR last_price_at <= $3::timestamptz)`,
          [
            d.price.toFixed(10),
            fxRate.toFixed(6),
            executedAt.toISOString(),
            d.assetId,
            user.id,
          ]
        );
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        await sqlClient.query(
          `UPDATE duitku.assets SET last_price = $1::numeric, last_price_at = $2::timestamptz
           WHERE id = $3::uuid AND user_id = $4::uuid
             AND (last_price_at IS NULL OR last_price_at <= $2::timestamptz)`,
          [(d.price * fxRate).toFixed(10), executedAt.toISOString(), d.assetId, user.id]
        );
      }
    }

    return NextResponse.json({ transaction: created, walletTransactionId: insertRows[0]?.wallet_transaction_id ?? null }, { status: 201 });
  }

  if (d.action === "delete_transaction") {
    const rows = (await sqlClient.query(
      `SELECT it.id, it.portfolio_id AS "portfolioId", it.asset_id AS "assetId",
              it.kind, it.quantity, it.price, it.fee, it.tax, it.fx_rate AS "fxRate",
              it.source_wallet_id AS "sourceWalletId",
              it.executed_at AS "executedAt",
              to_jsonb(it)->>'wallet_transaction_id' AS "walletTransactionId",
              a.symbol
       FROM duitku.investment_transactions it
       JOIN duitku.assets a ON a.id = it.asset_id AND a.user_id = it.user_id
       WHERE it.id = $1::uuid AND it.user_id = $2::uuid AND it.deleted_at IS NULL
       LIMIT 1`,
      [d.id, user.id]
    )) as unknown as Record<string, unknown>[];
    const existing = rows[0];
    if (!existing) {
      return NextResponse.json(
        { error: "Transaksi investasi tidak ditemukan" },
        { status: 404 }
      );
    }
    // Menghapus pembelian/split tidak boleh membuat penjualan berikutnya
    // menjadi oversell.
    if (existing.kind === "buy" || existing.kind === "split") {
      const all = await loadHoldingTxns(
        user.id,
        String(existing.portfolioId),
        String(existing.assetId)
      );
      const remaining = all.filter((t) => t.id !== existing.id);
      if (replayUnits(remaining) === null) {
        return NextResponse.json(
          {
            error:
              "Transaksi ini tidak dapat dihapus karena penjualan berikutnya akan melebihi kepemilikan. Hapus transaksi penjualan terkait terlebih dahulu.",
          },
          { status: 400 }
        );
      }
    }

    // Tentukan transaksi dompet yang harus ikut dihapus (soft) agar saldo
    // kembali: tautan eksplisit, atau untuk data lama pra-tautan,
    // pencocokan persis (dompet+nominal+waktu+label) bila kandidatnya
    // tepat satu.
    let walletTxnId = existing.walletTransactionId
      ? String(existing.walletTransactionId)
      : null;
    if (!walletTxnId && existing.sourceWalletId && existing.kind !== "split") {
      const qty = Number(existing.quantity);
      const price = Number(existing.price);
      const fee = Number(existing.fee);
      const tax = Number(existing.tax);
      const fx = Number(existing.fxRate || 1);
      const gross = qty * price * fx;
      const cashflow =
        existing.kind === "buy"
          ? -(gross + fee + tax)
          : existing.kind === "sell" || existing.kind === "dividend"
            ? gross - fee - tax
            : -(fee + tax);
      if (cashflow !== 0) {
        const label =
          existing.kind === "buy"
            ? "Beli"
            : existing.kind === "sell"
              ? "Jual"
              : existing.kind === "dividend"
                ? "Dividen"
                : "Biaya investasi";
        const candidates = await sqlClient.query(
          `SELECT t.id FROM duitku.transactions t
           WHERE t.user_id = $1::uuid AND t.wallet_id = $2::uuid
             AND t.type = $3::duitku.txn_type
             AND t.amount = $4::numeric
             AND t.occurred_at = $5::timestamptz
             AND t.merchant = $6
             AND t.deleted_at IS NULL`,
          [
            user.id,
            existing.sourceWalletId,
            cashflow < 0 ? "expense" : "income",
            Math.abs(cashflow).toFixed(2),
            new Date(String(existing.executedAt)).toISOString(),
            `${label} ${existing.symbol}`,
          ]
        );
        if (candidates.length === 1) walletTxnId = String(candidates[0].id);
      }
    }

    // Atomik: soft-delete transaksi investasi + transaksi dompet tertaut.
    const deleted = await sqlClient.query(
      `WITH inv AS (
         UPDATE duitku.investment_transactions
         SET deleted_at = now()
         WHERE id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL
         RETURNING id
       ),
       wallet_txn AS (
         UPDATE duitku.transactions
         SET deleted_at = now(), updated_at = now()
         WHERE id = $3::uuid AND user_id = $2::uuid AND deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM inv)
         RETURNING id
       )
       SELECT (SELECT id FROM inv) AS inv_id,
              (SELECT id FROM wallet_txn) AS wallet_txn_id`,
      [d.id, user.id, walletTxnId]
    );
    if (!deleted[0]?.inv_id) {
      return NextResponse.json(
        { error: "Transaksi investasi tidak ditemukan" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      ok: true,
      walletTransactionDeleted: Boolean(deleted[0].wallet_txn_id),
    });
  }

  if (d.action === "update_portfolio") {
    const updated = await db
      .update(portfolios)
      .set({ name: d.name, broker: d.broker?.trim() || null })
      .where(and(eq(portfolios.id, d.id), eq(portfolios.userId, user.id)))
      .returning({ id: portfolios.id });
    if (updated.length === 0) {
      return NextResponse.json({ error: "Portofolio tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_portfolio") {
    const [owned] = await db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, d.id), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!owned) {
      return NextResponse.json({ error: "Portofolio tidak ditemukan" }, { status: 404 });
    }
    const used = (await sqlClient.query(
      `SELECT count(*)::int AS c FROM duitku.investment_transactions
       WHERE portfolio_id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL`,
      [d.id, user.id]
    )) as unknown as { c: number }[];
    if (Number(used[0]?.c ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Portofolio masih punya transaksi investasi. Hapus transaksinya terlebih dahulu agar riwayat tidak hilang tanpa jejak.",
        },
        { status: 400 }
      );
    }
    await db
      .delete(portfolios)
      .where(and(eq(portfolios.id, d.id), eq(portfolios.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  if (d.action === "update_asset") {
    const [owned] = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.id, d.id), eq(assets.userId, user.id)))
      .limit(1);
    if (!owned) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
    }
    try {
      await db
        .update(assets)
        .set({
          name: d.name,
          symbol: d.symbol,
          type: d.type,
          currency: d.currency,
          priceSource: d.priceSource,
        })
        .where(and(eq(assets.id, d.id), eq(assets.userId, user.id)));
    } catch {
      return NextResponse.json(
        { error: "Aset lain dengan kode dan tipe ini sudah ada." },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_asset") {
    const [owned] = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.id, d.id), eq(assets.userId, user.id)))
      .limit(1);
    if (!owned) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
    }
    const used = (await sqlClient.query(
      `SELECT count(*)::int AS c FROM duitku.investment_transactions
       WHERE asset_id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL`,
      [d.id, user.id]
    )) as unknown as { c: number }[];
    if (Number(used[0]?.c ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Aset masih punya transaksi investasi. Hapus transaksinya terlebih dahulu agar riwayat tidak hilang tanpa jejak.",
        },
        { status: 400 }
      );
    }
    await db.delete(assets).where(and(eq(assets.id, d.id), eq(assets.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Aksi tidak dikenal" }, { status: 400 });
}
