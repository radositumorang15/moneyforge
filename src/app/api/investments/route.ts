import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  portfolios,
  assets,
  investmentTransactions,
  priceHistory,
  transactions,
  categories,
  wallets,
} from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { getInvestmentPositions } from "@/server/services/finance";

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
    lastPrice: z.number().nonnegative().optional(),
  }),
  z.object({
    action: z.literal("record_transaction"),
    portfolioId: z.string().uuid(),
    assetId: z.string().uuid(),
    kind: z.enum(["buy", "sell", "dividend", "split", "fee"]),
    quantity: z.number().nonnegative(),
    price: z.number().nonnegative(),
    fee: z.number().nonnegative().default(0),
    tax: z.number().nonnegative().default(0),
    fxRate: z.number().positive().default(1),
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
    price: z.number().positive(),
  }),
  z.object({
    action: z.literal("delete_transaction"),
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
    try {
      const [created] = await db
        .insert(assets)
        .values({
          userId: user.id,
          type: d.type,
          symbol: d.symbol,
          name: d.name,
          currency: d.currency,
          lastPrice: d.lastPrice != null ? d.lastPrice.toFixed(10) : null,
          lastPriceAt: d.lastPrice != null ? new Date() : null,
        })
        .returning();
      return NextResponse.json({ asset: created }, { status: 201 });
    } catch {
      return NextResponse.json(
        { error: "Aset dengan kode dan tipe ini sudah ada." },
        { status: 409 }
      );
    }
  }

  if (d.action === "update_price") {
    const [ownedAsset] = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)))
      .limit(1);
    if (!ownedAsset) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
    }
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    await db
      .update(assets)
      .set({ lastPrice: d.price.toFixed(10), lastPriceAt: now })
      .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)));

    await db
      .insert(priceHistory)
      .values({
        assetId: d.assetId,
        priceDate: today,
        closePrice: d.price.toFixed(10),
        source: "manual",
      })
      .onConflictDoNothing();

    return NextResponse.json({ ok: true });
  }

  if (d.action === "record_transaction") {
    const executedAt = d.executedAt ? new Date(d.executedAt) : new Date();
    if (Number.isNaN(executedAt.getTime())) {
      return NextResponse.json({ error: "Tanggal transaksi tidak valid" }, { status: 400 });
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
      .select({ id: assets.id, symbol: assets.symbol })
      .from(assets)
      .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)))
      .limit(1);
    if (!ownedAsset) {
      return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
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
    const [created] = await db
      .insert(investmentTransactions)
      .values({
        userId: user.id,
        portfolioId: d.portfolioId,
        assetId: d.assetId,
        kind: d.kind,
        quantity: d.quantity.toFixed(10),
        price: d.price.toFixed(10),
        fee: d.fee.toFixed(2),
        tax: d.tax.toFixed(2),
        fxRate: d.fxRate.toFixed(6),
        sourceWalletId: d.sourceWalletId || null,
        executedAt,
        note: d.note || null,
      })
      .returning();

    // Update lastPrice if buy/sell
    if ((d.kind === "buy" || d.kind === "sell") && d.price > 0) {
      await db
        .update(assets)
        .set({ lastPrice: (d.price * d.fxRate).toFixed(10), lastPriceAt: executedAt })
        .where(and(eq(assets.id, d.assetId), eq(assets.userId, user.id)));
    }

    // Optionally reflect in cashflow wallet
    if (d.sourceWalletId && (d.kind === "buy" || d.kind === "dividend")) {
      const total =
        d.kind === "buy"
          ? d.quantity * d.price * d.fxRate + d.fee + d.tax
          : Math.max(0, d.quantity * d.price * d.fxRate - d.fee - d.tax);
      if (total > 0) {
        const txnType = d.kind === "buy" ? "expense" : "income";
        const [cat] = await db
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.userId, user.id), eq(categories.type, txnType)))
          .limit(1);

        await db.insert(transactions).values({
          userId: user.id,
          type: txnType,
          walletId: d.sourceWalletId,
          categoryId: cat?.id ?? null,
          amount: total.toFixed(2),
          occurredAt: executedAt,
          merchant: `${d.kind === "buy" ? "Beli" : "Dividen"} ${ownedAsset.symbol ?? "Investasi"}`,
          note: d.note || "Otomatis dari modul investasi",
        });
      }
    }

    return NextResponse.json({ transaction: created }, { status: 201 });
  }

  if (d.action === "delete_transaction") {
    await db
      .update(investmentTransactions)
      .set({ deletedAt: new Date() })
      .where(and(eq(investmentTransactions.id, d.id), eq(investmentTransactions.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
