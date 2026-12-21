import { NextResponse } from "next/server";
import { getSessionUser, isMissingSchemaError } from "@/lib/auth";
import { sqlClient } from "@/db";
import { getInvestmentPositions } from "@/server/services/finance";
import { isUuid } from "@/server/services/ownership";

/**
 * Detail aset (FR-I detail): katalog aset, posisi per portofolio,
 * riwayat transaksi aset ini, dan riwayat harga untuk grafik.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ assetId: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { assetId } = await params;
  if (!isUuid(assetId)) {
    return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
  }

  const data = await getInvestmentPositions(user.id);
  const asset = data.assets.find((a) => a.id === assetId);
  if (!asset) {
    return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
  }
  const positions = data.positions.filter((p) => p.assetId === assetId);

  const [txnRows, priceRows] = await Promise.all([
    sqlClient.query(
      `SELECT it.id, it.portfolio_id AS "portfolioId", p.name AS "portfolioName",
              it.kind, it.quantity, it.price, it.fee, it.tax,
              it.fx_rate AS "fxRate", it.executed_at AS "executedAt", it.note,
              it.source_wallet_id AS "sourceWalletId"
       FROM duitku.investment_transactions it
       JOIN duitku.portfolios p ON p.id = it.portfolio_id AND p.user_id = it.user_id
       WHERE it.asset_id = $1::uuid AND it.user_id = $2::uuid
         AND it.deleted_at IS NULL
       ORDER BY it.executed_at DESC, it.created_at DESC`,
      [assetId, user.id]
    ) as unknown as Promise<Record<string, unknown>[]>,
    (sqlClient.query(
      `SELECT price_date AS "priceDate", close_price AS "closePrice",
              source, COALESCE(to_jsonb(price_history)->>'fx_rate', '1') AS "fxRate"
       FROM duitku.price_history
       WHERE asset_id = $1::uuid
       ORDER BY price_date ASC`,
      [assetId]
    ) as unknown as Promise<Record<string, unknown>[]>).catch((err) => {
      if (isMissingSchemaError(err)) return [] as Record<string, unknown>[];
      throw err;
    }),
  ]);

  return NextResponse.json({
    baseCurrency: data.baseCurrency,
    asset: {
      ...asset,
      lastPriceAt: asset.lastPriceAt ? new Date(asset.lastPriceAt).toISOString() : null,
    },
    positions,
    totals: {
      units: positions.reduce((s, p) => s + p.units, 0),
      totalCost: positions.reduce((s, p) => s + p.totalCost, 0),
      marketValue: positions.reduce((s, p) => s + p.marketValue, 0),
      unrealizedPL: positions.reduce((s, p) => s + p.unrealizedPL, 0),
      realizedPL: positions.reduce((s, p) => s + p.realizedPL, 0),
      dividends: positions.reduce((s, p) => s + p.dividends, 0),
    },
    transactions: txnRows.map((t) => ({
      id: String(t.id),
      portfolioId: String(t.portfolioId),
      portfolioName: String(t.portfolioName),
      kind: String(t.kind),
      quantity: Number(t.quantity),
      price: Number(t.price),
      fee: Number(t.fee),
      tax: Number(t.tax),
      fxRate: Number(t.fxRate || 1),
      executedAt: new Date(String(t.executedAt)).toISOString(),
      note: t.note ? String(t.note) : null,
    })),
    priceHistory: priceRows.map((r) => ({
      date: String(r.priceDate).slice(0, 10),
      closePrice: Number(r.closePrice),
      fxRate: Number(r.fxRate || 1),
      source: String(r.source),
    })),
  });
}
