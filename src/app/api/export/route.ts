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
import { getSessionUser, isMissingSchemaError } from "@/lib/auth";

// Select eksplisit kolom lama untuk fallback pra-migrasi (account_number,
// reminder_days, pinned/tags belum ada di database).
async function selectWallets(userId: string) {
  try {
    return await db.select().from(wallets).where(eq(wallets.userId, userId));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: wallets.id, userId: wallets.userId, type: wallets.type, name: wallets.name,
        openingBalance: wallets.openingBalance, includeInTotal: wallets.includeInTotal,
        creditLimit: wallets.creditLimit, statementDay: wallets.statementDay,
        dueDay: wallets.dueDay, cardLast4: wallets.cardLast4, color: wallets.color,
        archivedAt: wallets.archivedAt, createdAt: wallets.createdAt,
      })
      .from(wallets)
      .where(eq(wallets.userId, userId));
    return rows.map((r) => ({ ...r, accountNumber: null as string | null }));
  }
}

async function selectBills(userId: string) {
  try {
    return await db.select().from(bills).where(eq(bills.userId, userId));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: bills.id, userId: bills.userId, name: bills.name, amount: bills.amount,
        dueDate: bills.dueDate, frequency: bills.frequency, categoryId: bills.categoryId,
        walletId: bills.walletId, paidTransactionId: bills.paidTransactionId,
        paidAt: bills.paidAt, createdAt: bills.createdAt,
      })
      .from(bills)
      .where(eq(bills.userId, userId));
    return rows.map((r) => ({ ...r, reminderDays: 1 }));
  }
}

async function selectNotes(userId: string) {
  try {
    return await db.select().from(notes).where(eq(notes.userId, userId));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: notes.id, userId: notes.userId, title: notes.title, body: notes.body,
        noteDate: notes.noteDate, transactionId: notes.transactionId,
        createdAt: notes.createdAt, updatedAt: notes.updatedAt,
      })
      .from(notes)
      .where(eq(notes.userId, userId));
    return rows.map((r) => ({ ...r, pinned: false, tags: [] as string[] }));
  }
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "csv";

  if (format === "json") {
    const [w, c, t, b, g, bi, de, n, p, a, it] = await Promise.all([
      selectWallets(user.id),
      db.select().from(categories).where(eq(categories.userId, user.id)),
      db.select().from(transactions).where(eq(transactions.userId, user.id)),
      db.select().from(budgets).where(eq(budgets.userId, user.id)),
      db.select().from(goals).where(eq(goals.userId, user.id)),
      selectBills(user.id),
      db.select().from(debts).where(eq(debts.userId, user.id)),
      selectNotes(user.id),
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
    selectWallets(user.id),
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
