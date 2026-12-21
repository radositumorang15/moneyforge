import { NextResponse } from "next/server";
import { eq, isNull, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  transactions,
  wallets,
  categories,
  budgets,
  goals,
  bills,
  debts,
  notes,
  portfolios,
  assets,
  investmentTransactions,
} from "@/db/schema";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "csv";

  if (format === "json") {
    const [w, c, t, b, g, bi, de, n, p, a, it] = await Promise.all([
      db.select().from(wallets).where(eq(wallets.userId, user.id)),
      db.select().from(categories).where(eq(categories.userId, user.id)),
      db.select().from(transactions).where(eq(transactions.userId, user.id)),
      db.select().from(budgets).where(eq(budgets.userId, user.id)),
      db.select().from(goals).where(eq(goals.userId, user.id)),
      db.select().from(bills).where(eq(bills.userId, user.id)),
      db.select().from(debts).where(eq(debts.userId, user.id)),
      db.select().from(notes).where(eq(notes.userId, user.id)),
      db.select().from(portfolios).where(eq(portfolios.userId, user.id)),
      db.select().from(assets).where(eq(assets.userId, user.id)),
      db
        .select()
        .from(investmentTransactions)
        .where(eq(investmentTransactions.userId, user.id)),
    ]);

    return new NextResponse(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          user,
          wallets: w,
          categories: c,
          transactions: t,
          budgets: b,
          goals: g,
          bills: bi,
          debts: de,
          notes: n,
          portfolios: p,
          assets: a,
          investmentTransactions: it,
        },
        null,
        2
      ),
      {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="duitku-export-${new Date()
            .toISOString()
            .slice(0, 10)}.json"`,
        },
      }
    );
  }

  // CSV export of transactions
  const [txns, cats, ws] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, user.id))
      .orderBy(desc(transactions.occurredAt)),
    db.select().from(categories).where(eq(categories.userId, user.id)),
    db.select().from(wallets).where(eq(wallets.userId, user.id)),
  ]);

  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  const wMap = new Map(ws.map((w) => [w.id, w.name]));

  const esc = (v: string | null | undefined) =>
    `"${String(v ?? "").replaceAll('"', '""')}"`;

  const lines = [
    "Tanggal,Tipe,Dompet,Dompet Tujuan,Kategori,Merchant,Nominal,Catatan",
    ...txns
      .filter((t) => !t.deletedAt)
      .map((t) =>
        [
          esc(t.occurredAt.toISOString()),
          esc(t.type),
          esc(wMap.get(t.walletId) ?? ""),
          esc(t.toWalletId ? wMap.get(t.toWalletId) ?? "" : ""),
          esc(t.categoryId ? catMap.get(t.categoryId) ?? "" : ""),
          esc(t.merchant),
          t.amount,
          esc(t.note),
        ].join(",")
      ),
  ];

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="duitku-transaksi-${new Date()
        .toISOString()
        .slice(0, 10)}.csv"`,
    },
  });
}
