import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, sqlClient } from "@/db";
import {
  transactions,
  wallets,
  categories,
  goals,
  bills,
  notes,
  portfolios,
  assets,
} from "@/db/schema";
import { getSessionUser, isMissingSchemaError } from "@/lib/auth";
import { buildCsv } from "@/lib/csv";
import { buildPdf, type PdfLine } from "@/lib/pdf";
import { formatMoneyText, formatDateID } from "@/lib/format";
import { computeReport } from "@/server/services/reports";
import { getSplitsMap } from "@/server/services/finance";

/**
 * Ekspor data pengguna (FR-E1/E3):
 * - format=csv             transaksi (tags, split, BOM, anti formula-injection)
 * - format=csv-investments transaksi investasi
 * - format=pdf             laporan periode (ringkasan, kategori, tren)
 * - format=json            semua tabel pengguna (tanpa password/token)
 */

// Select eksplisit kolom lama untuk fallback pra-migrasi.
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

async function selectTransactions(userId: string) {
  try {
    return await db.select().from(transactions).where(eq(transactions.userId, userId));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: transactions.id, userId: transactions.userId, type: transactions.type,
        walletId: transactions.walletId, toWalletId: transactions.toWalletId,
        categoryId: transactions.categoryId, amount: transactions.amount,
        occurredAt: transactions.occurredAt, merchant: transactions.merchant,
        note: transactions.note, tags: transactions.tags,
        deletedAt: transactions.deletedAt, createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId));
    return rows.map((r) => ({
      ...r,
      isAdjustment: false,
      recurringRuleId: null,
      currency: null as string | null,
      originalAmount: null as string | null,
      fxRate: "1",
      clientId: null as string | null,
    }));
  }
}

async function selectAssets(userId: string) {
  try {
    return await db.select().from(assets).where(eq(assets.userId, userId));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select({
        id: assets.id, userId: assets.userId, type: assets.type,
        symbol: assets.symbol, name: assets.name, currency: assets.currency,
        priceSource: assets.priceSource, lastPrice: assets.lastPrice,
        lastPriceAt: assets.lastPriceAt, createdAt: assets.createdAt,
      })
      .from(assets)
      .where(eq(assets.userId, userId));
    return rows.map((r) => ({ ...r, lastFxRate: "1" }));
  }
}

/** Query tabel opsional: pra-migrasi -> array kosong (bukan error). */
async function optionalRows(query: string, params: unknown[]): Promise<unknown[]> {
  try {
    return (await sqlClient.query(query, params)) as unknown as unknown[];
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }
}

function downloadHeaders(contentType: string, filename: string) {
  return {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store",
  };
}

const today = () => new Date().toISOString().slice(0, 10);

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "csv";
  if (!["csv", "csv-investments", "pdf", "json"].includes(format)) {
    return NextResponse.json(
      { error: "Format ekspor harus csv, csv-investments, pdf, atau json" },
      { status: 400 }
    );
  }

  if (format === "json") {
    const [
      w, c, t, b, g, bi, de, n, p, a, it,
      goalContributions, debtPayments, priceHistory, notifications,
      recurringRules, dcaReminders, transactionSplits, attachmentsMeta,
    ] = await Promise.all([
      selectWallets(user.id),
      db.select().from(categories).where(eq(categories.userId, user.id)),
      selectTransactions(user.id),
      optionalRows(
        `SELECT * FROM duitku.budgets WHERE user_id = $1::uuid ORDER BY period ASC`,
        [user.id]
      ),
      db.select().from(goals).where(eq(goals.userId, user.id)),
      selectBills(user.id),
      optionalRows(`SELECT * FROM duitku.debts WHERE user_id = $1::uuid`, [user.id]),
      selectNotes(user.id),
      db.select().from(portfolios).where(eq(portfolios.userId, user.id)),
      selectAssets(user.id),
      optionalRows(
        `SELECT * FROM duitku.investment_transactions WHERE user_id = $1::uuid ORDER BY executed_at ASC`,
        [user.id]
      ),
      optionalRows(
        `SELECT * FROM duitku.goal_contributions WHERE user_id = $1::uuid ORDER BY contributed_at ASC`,
        [user.id]
      ),
      optionalRows(
        `SELECT * FROM duitku.debt_payments WHERE user_id = $1::uuid ORDER BY paid_at ASC`,
        [user.id]
      ),
      optionalRows(
        `SELECT ph.* FROM duitku.price_history ph
         JOIN duitku.assets a ON a.id = ph.asset_id
         WHERE a.user_id = $1::uuid ORDER BY ph.price_date ASC`,
        [user.id]
      ),
      optionalRows(
        `SELECT id, kind, title, body, link, read_at, created_at
         FROM duitku.notifications WHERE user_id = $1::uuid ORDER BY created_at ASC`,
        [user.id]
      ),
      optionalRows(
        `SELECT * FROM duitku.recurring_rules WHERE user_id = $1::uuid`,
        [user.id]
      ),
      optionalRows(
        `SELECT * FROM duitku.dca_reminders WHERE user_id = $1::uuid`,
        [user.id]
      ),
      optionalRows(
        `SELECT * FROM duitku.transaction_splits WHERE user_id = $1::uuid`,
        [user.id]
      ),
      // Metadata lampiran saja; isi base64 tidak ikut agar berkas JSON
      // tetap ringan (unduh lampiran lewat halaman transaksi).
      optionalRows(
        `SELECT id, transaction_id, file_name, mime_type, size_bytes, created_at
         FROM duitku.attachments WHERE user_id = $1::uuid`,
        [user.id]
      ),
    ]);

    // Profil pengguna tanpa data sensitif (password/token tidak pernah ikut).
    const { ...safeUser } = user as Record<string, unknown>;
    delete safeUser.passwordHash;
    delete safeUser.password_hash;

    return new NextResponse(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          user: safeUser,
          wallets: w,
          categories: c,
          transactions: t,
          transactionSplits,
          attachments: attachmentsMeta,
          budgets: b,
          goals: g,
          goalContributions,
          bills: bi,
          debts: de,
          debtPayments,
          notes: n,
          portfolios: p,
          assets: a,
          investmentTransactions: it,
          priceHistory,
          notifications,
          recurringRules,
          dcaReminders,
        },
        null,
        2
      ),
      { headers: downloadHeaders("application/json", `duitku-export-${today()}.json`) }
    );
  }

  if (format === "csv-investments") {
    const [rows, assetRows, portfolioRows, walletRows] = await Promise.all([
      optionalRows(
        `SELECT * FROM duitku.investment_transactions
         WHERE user_id = $1::uuid AND deleted_at IS NULL ORDER BY executed_at ASC`,
        [user.id]
      ) as Promise<Record<string, unknown>[]>,
      selectAssets(user.id),
      db.select().from(portfolios).where(eq(portfolios.userId, user.id)),
      selectWallets(user.id),
    ]);
    const assetMap = new Map(assetRows.map((a) => [a.id, a]));
    const portfolioMap = new Map(portfolioRows.map((p) => [p.id, p.name]));
    const walletMap = new Map(walletRows.map((w) => [w.id, w.name]));
    const kindLabel: Record<string, string> = {
      buy: "Beli", sell: "Jual", dividend: "Dividen", split: "Split", fee: "Biaya",
    };
    const csv = buildCsv([
      ["Tanggal", "Portofolio", "Kode Aset", "Nama Aset", "Tipe Aset", "Jenis",
       "Unit", "Harga", "Mata Uang Aset", "Kurs", "Biaya", "Pajak", "Dompet", "Catatan"],
      ...rows.map((r) => {
        const asset = assetMap.get(String(r.asset_id));
        return [
          new Date(String(r.executed_at)).toISOString(),
          portfolioMap.get(String(r.portfolio_id)) ?? "",
          asset?.symbol ?? "",
          asset?.name ?? "",
          asset?.type ?? "",
          kindLabel[String(r.kind)] ?? String(r.kind),
          String(r.quantity),
          String(r.price),
          asset?.currency.trim() ?? "",
          String(r.fx_rate ?? 1),
          String(r.fee ?? 0),
          String(r.tax ?? 0),
          r.source_wallet_id ? walletMap.get(String(r.source_wallet_id)) ?? "" : "",
          r.note ? String(r.note) : "",
        ];
      }),
    ]);
    return new NextResponse(csv, {
      headers: downloadHeaders("text/csv; charset=utf-8", `duitku-investasi-${today()}.csv`),
    });
  }

  if (format === "pdf") {
    const period = searchParams.get("period") ?? undefined;
    if (period && !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(period)) {
      return NextResponse.json(
        { error: "Parameter period harus format YYYY-MM-01" },
        { status: 400 }
      );
    }
    const monthsParam = searchParams.get("months");
    const months = monthsParam === null ? 6 : Number(monthsParam);
    if (!Number.isInteger(months) || months < 1 || months > 24) {
      return NextResponse.json(
        { error: "Parameter months harus bilangan bulat 1-24" },
        { status: 400 }
      );
    }
    const report = await computeReport(user.id, { months, period });
    const currency = user.currency;
    const money = (v: number) => formatMoneyText(v, currency);
    const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;
    const s = report.summary;
    const ms = report.monthSummary;

    const lines: PdfLine[] = [
      { text: "Laporan Keuangan MoneyForge", size: 18, bold: true },
      {
        text: `Periode: ${report.periodLabel} (${formatDateID(report.periodStart)} - ${formatDateID(report.periodEnd)})`,
        size: 11,
        spaceBefore: 4,
      },
      { text: `Diekspor: ${formatDateID(new Date())} untuk ${user.name} (${user.email})`, size: 10, color: [0.4, 0.4, 0.45] },
      { text: "Ringkasan Periode", size: 13, bold: true, spaceBefore: 16 },
      { text: `Total pemasukan   : ${money(s.totalIncome)}` },
      { text: `Total pengeluaran : ${money(s.totalExpense)}` },
      { text: `Arus kas bersih   : ${money(s.netCashflow)}` },
      { text: `Rasio tabungan    : ${pct(s.savingsRatio)}` },
      {
        text: `Banding periode lalu: pemasukan ${pct(ms.incomeDeltaPct)}, pengeluaran ${pct(ms.expenseDeltaPct)} (lalu: masuk ${money(ms.previous.income)}, keluar ${money(ms.previous.expense)})`,
      },
      ...(ms.largestCategory
        ? [{
            text: `Kategori pengeluaran terbesar: ${ms.largestCategory.name} ${money(ms.largestCategory.value)} (${pct(ms.largestCategory.pct)} dari pengeluaran)`,
          }]
        : []),
      { text: "Pengeluaran per Kategori", size: 13, bold: true, spaceBefore: 16 },
      ...(report.expenseBreakdown.length
        ? report.expenseBreakdown.map((c) => ({
            text: `- ${c.name}: ${money(c.value)} (${pct(c.pct)})`,
          }))
        : [{ text: "Belum ada pengeluaran pada periode ini." }]),
      { text: "Pemasukan per Kategori", size: 13, bold: true, spaceBefore: 16 },
      ...(report.incomeBreakdown.length
        ? report.incomeBreakdown.map((c) => ({
            text: `- ${c.name}: ${money(c.value)} (${pct(c.pct)})`,
          }))
        : [{ text: "Belum ada pemasukan pada periode ini." }]),
      { text: `Tren Arus Kas ${months} Periode`, size: 13, bold: true, spaceBefore: 16 },
      { text: "Periode | Pemasukan | Pengeluaran | Bersih | Rasio Tabungan", bold: true },
      ...report.monthly.map((m) => ({
        text: `${m.fullLabel} | ${money(m.income)} | ${money(m.expense)} | ${money(m.net)} | ${pct(m.savingsRatio)}`,
      })),
      { text: "Arus Kas per Dompet (periode ini)", size: 13, bold: true, spaceBefore: 16 },
      ...(report.byWallet.length
        ? report.byWallet.map((w) => ({
            text: `- ${w.name}: masuk ${money(w.income)}, keluar ${money(w.expense)}, bersih ${money(w.net)}, saldo kini ${money(w.balance)}`,
          }))
        : [{ text: "Belum ada arus kas per dompet pada periode ini." }]),
      ...(report.byMerchant.length
        ? [
            { text: "Merchant Terbesar (pengeluaran)", size: 13, bold: true, spaceBefore: 16 },
            ...report.byMerchant.slice(0, 10).map((m) => ({
              text: `- ${m.name}: ${money(m.expense)} (${m.count}x)`,
            })),
          ]
        : []),
      {
        text: "Catatan: penyesuaian saldo dan arus kas sistem (investasi/tabungan target/utang) tidak dihitung sebagai pemasukan/pengeluaran. Transaksi split dihitung per kategori split.",
        size: 9,
        color: [0.4, 0.4, 0.45],
        spaceBefore: 20,
      },
    ];
    const pdf = buildPdf(`Laporan Keuangan ${report.periodLabel}`, lines);
    return new NextResponse(Buffer.from(pdf), {
      headers: downloadHeaders(
        "application/pdf",
        `duitku-laporan-${report.period.slice(0, 7)}.pdf`
      ),
    });
  }

  // CSV transaksi
  const [txns, cats, ws] = await Promise.all([
    selectTransactions(user.id).then((rows) =>
      rows
        .filter((t) => !t.deletedAt)
        .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    ),
    db.select().from(categories).where(eq(categories.userId, user.id)),
    selectWallets(user.id),
  ]);
  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  const wMap = new Map(ws.map((w) => [w.id, w.name]));
  const splitsMap = await getSplitsMap(user.id, txns.map((t) => t.id));
  const typeLabel: Record<string, string> = {
    income: "Pemasukan",
    expense: "Pengeluaran",
    transfer: "Transfer",
  };

  const csv = buildCsv([
    ["Tanggal", "Tipe", "Dompet", "Dompet Tujuan", "Kategori", "Merchant",
     "Nominal", "Mata Uang Asal", "Nominal Asal", "Kurs", "Catatan", "Tag", "Split Kategori"],
    ...txns.map((t) => {
      const splits = splitsMap.get(t.id) ?? [];
      return [
        t.occurredAt.toISOString(),
        typeLabel[t.type] ?? t.type,
        wMap.get(t.walletId) ?? "",
        t.toWalletId ? wMap.get(t.toWalletId) ?? "" : "",
        t.categoryId ? catMap.get(t.categoryId) ?? "" : "",
        t.merchant ?? "",
        t.amount,
        t.currency?.trim() ?? "",
        t.originalAmount ?? "",
        t.currency ? t.fxRate : "",
        t.note ?? "",
        (t.tags ?? []).join(", "),
        splits
          .map((sp) => `${catMap.get(sp.categoryId) ?? sp.categoryId}: ${sp.amount}`)
          .join("; "),
      ];
    }),
  ]);

  return new NextResponse(csv, {
    headers: downloadHeaders("text/csv; charset=utf-8", `duitku-transaksi-${today()}.csv`),
  });
}
