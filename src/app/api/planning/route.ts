import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { bills, debts, notes, transactions, wallets } from "@/db/schema";
import {
  getOwnedCategory,
  isAdjustmentCategory,
  getOrCreateSystemCategory,
  SYSTEM_CATEGORIES,
} from "@/server/services/ownership";
import { getUserPeriodSettings } from "@/server/services/finance";
import { checkBudgetAlerts } from "@/server/services/finance";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { zonedDateString, zonedTimeToUtc } from "@/lib/period";
import {
  BILL_FREQUENCIES,
  nextBillDueDate,
  diffDaysDateOnly,
  buildInstallmentSchedule,
  normalizeTags,
  type InstallmentInterval,
} from "@/lib/planning-math";

// Kolom lama (pra-migrasi) untuk fallback bila kolom baru belum ada.
const billFieldsLegacy = {
  id: bills.id,
  userId: bills.userId,
  name: bills.name,
  amount: bills.amount,
  dueDate: bills.dueDate,
  frequency: bills.frequency,
  categoryId: bills.categoryId,
  walletId: bills.walletId,
  paidTransactionId: bills.paidTransactionId,
  paidAt: bills.paidAt,
  createdAt: bills.createdAt,
};

const noteFieldsLegacy = {
  id: notes.id,
  userId: notes.userId,
  title: notes.title,
  body: notes.body,
  noteDate: notes.noteDate,
  transactionId: notes.transactionId,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
};

/** Tanggal dari driver bisa string "YYYY-MM-DD" atau Date. */
function dateOnly(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");
  const settings = await getUserPeriodSettings(user.id);
  const today = zonedDateString(new Date(), settings.timezone);

  if (kind === "bills") {
    const rows = (await sqlClient.query(
      `SELECT b.id, b.name, b.amount, b.due_date AS "dueDate", b.frequency,
              COALESCE((to_jsonb(b)->>'reminder_days')::int, 1) AS "reminderDays",
              b.category_id AS "categoryId", b.wallet_id AS "walletId",
              b.paid_transaction_id AS "paidTransactionId", b.paid_at AS "paidAt",
              b.created_at AS "createdAt",
              w.name AS "walletName", c.name AS "categoryName"
       FROM duitku.bills b
       LEFT JOIN duitku.wallets w ON w.id = b.wallet_id AND w.user_id = b.user_id
       LEFT JOIN duitku.categories c ON c.id = b.category_id AND c.user_id = b.user_id
       WHERE b.user_id = $1::uuid
       ORDER BY b.paid_at IS NOT NULL, b.due_date ASC`,
      [user.id]
    )) as unknown as Record<string, unknown>[];
    return NextResponse.json({
      today,
      bills: rows.map((b) => {
        const dueDate = dateOnly(b.dueDate);
        const overdueDays = b.paidAt ? 0 : Math.max(0, diffDaysDateOnly(dueDate, today) ?? 0);
        return {
          ...b,
          amount: Number(b.amount),
          dueDate,
          overdue: overdueDays > 0,
          overdueDays,
        };
      }),
    });
  }

  if (kind === "debts") {
    const [debtRows, paymentRows] = await Promise.all([
      sqlClient.query(
        `SELECT d.id, d.direction, d.counterparty, d.principal,
                d.paid_amount AS "paidAmount", d.due_date AS "dueDate", d.note,
                d.settled_at AS "settledAt", d.created_at AS "createdAt",
                (to_jsonb(d)->>'installment_count')::int AS "installmentCount",
                COALESCE(to_jsonb(d)->>'installment_interval', 'monthly') AS "installmentInterval",
                (to_jsonb(d)->>'installment_amount')::numeric AS "installmentAmount",
                COALESCE((to_jsonb(d)->>'interest_rate')::numeric, 0) AS "interestRate",
                to_jsonb(d)->>'first_due_date' AS "firstDueDate"
         FROM duitku.debts d
         WHERE d.user_id = $1::uuid
         ORDER BY d.settled_at IS NOT NULL, d.created_at DESC`,
        [user.id]
      ) as unknown as Promise<Record<string, unknown>[]>,
      sqlClient.query(
        `SELECT dp.id, dp.debt_id AS "debtId", dp.amount,
                dp.wallet_id AS "walletId", w.name AS "walletName",
                dp.paid_at AS "paidAt", dp.note,
                to_jsonb(dp)->>'transaction_id' AS "transactionId"
         FROM duitku.debt_payments dp
         LEFT JOIN duitku.wallets w ON w.id = dp.wallet_id AND w.user_id = dp.user_id
         WHERE dp.user_id = $1::uuid
         ORDER BY dp.paid_at DESC`,
        [user.id]
      ) as unknown as Promise<Record<string, unknown>[]>,
    ]);
    const paymentsByDebt = new Map<string, Record<string, unknown>[]>();
    for (const p of paymentRows) {
      const arr = paymentsByDebt.get(String(p.debtId)) ?? [];
      arr.push({
        id: p.id,
        amount: Number(p.amount),
        walletId: p.walletId,
        walletName: p.walletName ?? null,
        paidAt: p.paidAt,
        note: p.note,
        transactionId: p.transactionId ?? null,
      });
      paymentsByDebt.set(String(p.debtId), arr);
    }
    return NextResponse.json({
      debts: debtRows.map((d) => {
        const principal = Number(d.principal);
        const paidAmount = Number(d.paidAmount);
        const tenor = d.installmentCount != null ? Number(d.installmentCount) : null;
        const schedule =
          tenor && tenor > 0
            ? buildInstallmentSchedule({
                principal,
                tenor,
                interval: (d.installmentInterval as InstallmentInterval) || "monthly",
                annualInterestRatePct: Number(d.interestRate ?? 0),
                installmentAmount:
                  d.installmentAmount != null ? Number(d.installmentAmount) : null,
                firstDueDate: d.firstDueDate ? dateOnly(d.firstDueDate) : null,
                paidAmount,
              })
            : null;
        return {
          ...d,
          principal,
          paidAmount,
          remaining: Math.max(0, principal - paidAmount),
          installmentCount: tenor,
          installmentAmount:
            d.installmentAmount != null
              ? Number(d.installmentAmount)
              : schedule?.installmentAmount ?? null,
          interestRate: Number(d.interestRate ?? 0),
          firstDueDate: d.firstDueDate ? dateOnly(d.firstDueDate) : null,
          dueDate: d.dueDate ? dateOnly(d.dueDate) : null,
          schedule: schedule
            ? { totalPayment: schedule.totalPayment, rows: schedule.rows }
            : null,
          payments: paymentsByDebt.get(String(d.id)) ?? [],
        };
      }),
    });
  }

  if (kind === "notes") {
    const rows = (await sqlClient.query(
      `SELECT n.id, n.title, n.body, n.note_date AS "noteDate",
              COALESCE((to_jsonb(n)->>'pinned')::boolean, false) AS pinned,
              COALESCE(
                (SELECT array_agg(x) FROM jsonb_array_elements_text(
                   COALESCE(to_jsonb(n)->'tags', '[]'::jsonb)) AS x),
                '{}'::text[]
              ) AS tags,
              n.transaction_id AS "transactionId",
              n.created_at AS "createdAt", n.updated_at AS "updatedAt",
              t.type AS "txnType", t.amount AS "txnAmount",
              t.merchant AS "txnMerchant", t.occurred_at AS "txnOccurredAt",
              c.name AS "txnCategoryName", w.name AS "txnWalletName"
       FROM duitku.notes n
       LEFT JOIN duitku.transactions t
         ON t.id = n.transaction_id AND t.user_id = n.user_id AND t.deleted_at IS NULL
       LEFT JOIN duitku.categories c ON c.id = t.category_id AND c.user_id = n.user_id
       LEFT JOIN duitku.wallets w ON w.id = t.wallet_id AND w.user_id = n.user_id
       WHERE n.user_id = $1::uuid
       ORDER BY COALESCE((to_jsonb(n)->>'pinned')::boolean, false) DESC,
                n.note_date DESC, n.created_at DESC`,
      [user.id]
    )) as unknown as Record<string, unknown>[];
    return NextResponse.json({
      notes: rows.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        noteDate: dateOnly(n.noteDate),
        pinned: Boolean(n.pinned),
        tags: (n.tags as string[] | null) ?? [],
        transactionId: n.transactionId ?? null,
        linkedTransaction: n.transactionId
          ? {
              id: n.transactionId,
              type: n.txnType ?? null,
              amount: n.txnAmount != null ? Number(n.txnAmount) : null,
              merchant: n.txnMerchant ?? null,
              categoryName: n.txnCategoryName ?? null,
              walletName: n.txnWalletName ?? null,
              occurredAt: n.txnOccurredAt ?? null,
            }
          : null,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })),
    });
  }

  return NextResponse.json({ error: "Parameter kind wajib diisi" }, { status: 400 });
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Tanggal tidak valid");

const tagsSchema = z
  .array(z.string().max(60))
  .max(50)
  .transform((tags) => normalizeTags(tags))
  .refine((tags): tags is string[] => tags !== null, {
    message: "Tag maksimal 10, masing-masing maksimal 30 karakter",
  });

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_bill"),
    name: z.string().trim().min(1, "Nama tagihan wajib diisi").max(80),
    amount: z.number().positive("Nominal harus lebih dari 0"),
    dueDate: dateString,
    frequency: z.enum(BILL_FREQUENCIES).default("monthly"),
    walletId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    reminderDays: z
      .number()
      .int("Pengingat harus bilangan bulat hari")
      .min(0, "Pengingat minimal 0 hari")
      .max(30, "Pengingat maksimal 30 hari")
      .nullable()
      .optional()
      .transform((v) => v ?? 1),
  }),
  z.object({
    action: z.literal("pay_bill"),
    id: z.string().uuid(),
    walletId: z.string().uuid("Dompet pembayaran wajib dipilih"),
    amount: z.number().positive("Nominal pembayaran harus lebih dari 0").optional(),
    paidDate: dateString.optional(),
  }),
  z.object({
    action: z.literal("delete_bill"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("create_debt"),
    direction: z.enum(["debt", "receivable"]),
    counterparty: z.string().trim().min(1).max(80),
    principal: z.number().positive("Nominal pokok harus lebih dari 0"),
    dueDate: dateString.nullable().optional(),
    note: z.string().max(500).optional(),
    installmentCount: z
      .number()
      .int("Tenor harus bilangan bulat")
      .min(1, "Tenor minimal 1 kali")
      .max(600, "Tenor maksimal 600 kali")
      .nullable()
      .optional(),
    installmentInterval: z.enum(["weekly", "biweekly", "monthly"]).default("monthly"),
    installmentAmount: z
      .number()
      .positive("Angsuran per periode harus lebih dari 0")
      .nullable()
      .optional(),
    interestRate: z
      .number()
      .min(0, "Bunga tidak boleh negatif")
      .max(100, "Bunga maksimal 100% per tahun")
      .default(0),
    firstDueDate: dateString.nullable().optional(),
  }),
  z.object({
    action: z.literal("pay_debt"),
    id: z.string().uuid(),
    amount: z.number().positive("Nominal pembayaran harus lebih dari 0"),
    walletId: z.string().uuid("Dompet wajib dipilih"),
    paidDate: dateString.optional(),
    note: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal("delete_debt"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("create_note"),
    title: z.string().trim().min(1, "Judul catatan wajib diisi").max(120),
    body: z.string().trim().min(1, "Isi catatan wajib diisi").max(5000),
    noteDate: dateString.optional(),
    pinned: z.boolean().default(false),
    tags: tagsSchema.default([]),
    transactionId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    action: z.literal("update_note"),
    id: z.string().uuid(),
    title: z.string().trim().min(1, "Judul catatan wajib diisi").max(120).optional(),
    body: z.string().trim().min(1, "Isi catatan wajib diisi").max(5000).optional(),
    noteDate: dateString.optional(),
    pinned: z.boolean().optional(),
    tags: tagsSchema.optional(),
    transactionId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    action: z.literal("delete_note"),
    id: z.string().uuid(),
  }),
]);

async function walletOwnedBy(userId: string, walletId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)))
    .limit(1);
  return Boolean(row);
}

async function transactionOwnedBy(userId: string, transactionId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
    .limit(1);
  return Boolean(row);
}

/** Tanggal pilihan pengguna -> instant tengah hari zona pengguna. */
function paidInstant(dateStr: string | undefined, timezone: string): Date {
  if (!dateStr) return new Date();
  const [y, m, d] = dateStr.split("-").map(Number);
  return zonedTimeToUtc(y, m, d, timezone, 12);
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const settings = await getUserPeriodSettings(user.id);

  if (d.action === "create_bill") {
    if (d.walletId && !(await walletOwnedBy(user.id, d.walletId))) {
      return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
    }
    if (d.categoryId) {
      const category = await getOwnedCategory(user.id, d.categoryId);
      if (!category) {
        return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
      }
      if (category.type !== "expense" || isAdjustmentCategory(category)) {
        return NextResponse.json(
          { error: "Kategori tagihan harus kategori pengeluaran" },
          { status: 400 }
        );
      }
    }
    try {
      const [created] = await db
        .insert(bills)
        .values({
          userId: user.id,
          name: d.name,
          amount: d.amount.toFixed(2),
          dueDate: d.dueDate,
          frequency: d.frequency,
          reminderDays: d.reminderDays,
          walletId: d.walletId || null,
          categoryId: d.categoryId || null,
        })
        .returning();
      return NextResponse.json(
        { bill: { ...created, amount: Number(created.amount) } },
        { status: 201 }
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (d.reminderDays !== 1) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      const rows = await sqlClient`
        INSERT INTO duitku.bills (user_id, name, amount, due_date, frequency, wallet_id, category_id)
        VALUES (${user.id}::uuid, ${d.name}, ${d.amount.toFixed(2)}::numeric, ${d.dueDate}::date,
                ${d.frequency}, ${d.walletId || null}::uuid, ${d.categoryId || null}::uuid)
        RETURNING id, user_id, name, amount, due_date, frequency, category_id, wallet_id,
                  paid_transaction_id, paid_at, created_at
      `;
      const r = rows[0];
      return NextResponse.json(
        {
          bill: {
            id: r.id,
            userId: r.user_id,
            name: r.name,
            amount: Number(r.amount),
            dueDate: r.due_date,
            frequency: r.frequency,
            reminderDays: 1,
            categoryId: r.category_id,
            walletId: r.wallet_id,
            paidTransactionId: r.paid_transaction_id,
            paidAt: r.paid_at,
            createdAt: r.created_at,
          },
        },
        { status: 201 }
      );
    }
  }

  if (d.action === "pay_bill") {
    const [bill] = await db
      .select(billFieldsLegacy)
      .from(bills)
      .where(and(eq(bills.id, d.id), eq(bills.userId, user.id)))
      .limit(1);
    if (!bill) return NextResponse.json({ error: "Tagihan tidak ditemukan" }, { status: 404 });
    if (!(await walletOwnedBy(user.id, d.walletId))) {
      return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
    }
    // Idempoten: sudah lunas -> sukses tanpa transaksi baru.
    if (bill.paidAt) {
      return NextResponse.json({
        ok: true,
        alreadyPaid: true,
        paidTransactionId: bill.paidTransactionId,
      });
    }

    let catId = bill.categoryId;
    if (catId) {
      const category = await getOwnedCategory(user.id, catId);
      if (!category || category.type !== "expense" || isAdjustmentCategory(category)) {
        catId = null;
      }
    }
    if (!catId) {
      const rows = await sqlClient.query(
        `SELECT id FROM duitku.categories
         WHERE user_id = $1::uuid AND type = 'expense' AND archived_at IS NULL
         ORDER BY sort_order, name LIMIT 1`,
        [user.id]
      );
      catId = rows[0] ? String(rows[0].id) : null;
    }

    const payAmount = d.amount ?? Number(bill.amount);
    const paidAt = paidInstant(d.paidDate, settings.timezone);
    const nextDue = nextBillDueDate(dateOnly(bill.dueDate), bill.frequency);

    // Atomik satu statement: klaim tagihan (hanya bila belum lunas, jadi
    // klik dobel/race tidak menghasilkan transaksi dobel), buat transaksi
    // pengeluaran, tautkan, dan buat tagihan periode berikutnya.
    const reminderRows = await sqlClient.query(
      `SELECT COALESCE((to_jsonb(b)->>'reminder_days')::int, 1) AS r
       FROM duitku.bills b WHERE b.id = $1::uuid AND b.user_id = $2::uuid`,
      [d.id, user.id]
    );
    const reminder = Number(reminderRows[0]?.r ?? 1);
    // ID transaksi dibuat di sini agar klaim tagihan dapat langsung
    // menautkannya dalam satu UPDATE (menghindari update baris yang sama
    // dua kali dalam satu statement).
    const txnId = crypto.randomUUID();
    const runCte = (withReminder: boolean) =>
      sqlClient.query(
        `WITH claimed AS (
           UPDATE duitku.bills
           SET paid_at = $5::timestamptz, wallet_id = $3::uuid,
               paid_transaction_id = $9::uuid
           WHERE id = $1::uuid AND user_id = $2::uuid AND paid_at IS NULL
           RETURNING id, name, amount, frequency, category_id
         ),
         txn AS (
           INSERT INTO duitku.transactions
             (id, user_id, type, wallet_id, category_id, amount, occurred_at, merchant, note)
           SELECT $9::uuid, $2::uuid, 'expense', $3::uuid, $4::uuid, $6::numeric,
                  $5::timestamptz, claimed.name,
                  'Pelunasan tagihan: ' || claimed.name
           FROM claimed
           RETURNING id
         ),
         nxt AS (
           INSERT INTO duitku.bills
             (user_id, name, amount, due_date, frequency, wallet_id, category_id${
               withReminder ? ", reminder_days" : ""
             })
           SELECT $2::uuid, claimed.name, claimed.amount, $7::date,
                  claimed.frequency, $3::uuid, claimed.category_id${
                    withReminder ? ", $8::smallint" : ""
                  }
           FROM claimed
           WHERE $7::date IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM duitku.bills b2
               WHERE b2.user_id = $2::uuid AND b2.name = claimed.name
                 AND b2.due_date = $7::date AND b2.frequency = claimed.frequency
                 AND b2.paid_at IS NULL AND b2.id <> claimed.id
             )
           RETURNING id, due_date
         )
         SELECT (SELECT id FROM claimed) AS claimed_id,
                (SELECT id FROM txn) AS transaction_id,
                (SELECT id FROM nxt) AS next_bill_id,
                (SELECT due_date FROM nxt) AS next_due_date`,
        [d.id, user.id, d.walletId, catId, paidAt.toISOString(), payAmount.toFixed(2), nextDue, reminder, txnId]
      );

    let rows: Record<string, unknown>[];
    try {
      rows = (await runCte(true)) as unknown as Record<string, unknown>[];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      rows = (await runCte(false)) as unknown as Record<string, unknown>[];
    }

    if (!rows[0]?.claimed_id) {
      // Race: permintaan lain baru saja melunasi tagihan ini.
      const [again] = await db
        .select({ paidTransactionId: bills.paidTransactionId, paidAt: bills.paidAt })
        .from(bills)
        .where(and(eq(bills.id, d.id), eq(bills.userId, user.id)))
        .limit(1);
      return NextResponse.json({
        ok: true,
        alreadyPaid: true,
        paidTransactionId: again?.paidTransactionId ?? null,
      });
    }

    if (catId) {
      await checkBudgetAlerts(user.id, catId, paidAt).catch(() => {});
    }
    return NextResponse.json({
      ok: true,
      alreadyPaid: false,
      transactionId: rows[0].transaction_id,
      nextBillId: rows[0].next_bill_id ?? null,
      nextDueDate: rows[0].next_due_date ? dateOnly(rows[0].next_due_date) : null,
    });
  }

  if (d.action === "delete_bill") {
    const deleted = await db
      .delete(bills)
      .where(and(eq(bills.id, d.id), eq(bills.userId, user.id)))
      .returning({ id: bills.id });
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Tagihan tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  if (d.action === "create_debt") {
    const hasInstallment =
      d.installmentCount != null ||
      d.installmentAmount != null ||
      d.interestRate > 0 ||
      d.firstDueDate != null;
    // Angsuran dihitung server bila tenor ada tapi nominal tidak diisi.
    const schedule =
      d.installmentCount != null
        ? buildInstallmentSchedule({
            principal: d.principal,
            tenor: d.installmentCount,
            interval: d.installmentInterval,
            annualInterestRatePct: d.interestRate,
            installmentAmount: d.installmentAmount ?? null,
            firstDueDate: d.firstDueDate ?? d.dueDate ?? null,
          })
        : null;
    try {
      const [created] = await db
        .insert(debts)
        .values({
          userId: user.id,
          direction: d.direction,
          counterparty: d.counterparty,
          principal: d.principal.toFixed(2),
          dueDate: d.dueDate || null,
          note: d.note || null,
          installmentCount: d.installmentCount ?? null,
          installmentInterval: d.installmentInterval,
          installmentAmount: schedule
            ? schedule.installmentAmount.toFixed(2)
            : d.installmentAmount != null
              ? d.installmentAmount.toFixed(2)
              : null,
          interestRate: d.interestRate.toFixed(4),
          firstDueDate: d.firstDueDate || d.dueDate || null,
        })
        .returning({ id: debts.id });
      return NextResponse.json({ debt: { id: created.id } }, { status: 201 });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (hasInstallment) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      const rows = await sqlClient.query(
        `INSERT INTO duitku.debts (user_id, direction, counterparty, principal, due_date, note)
         VALUES ($1::uuid, $2::duitku.debt_direction, $3, $4::numeric, $5::date, $6)
         RETURNING id`,
        [user.id, d.direction, d.counterparty, d.principal.toFixed(2), d.dueDate || null, d.note || null]
      );
      return NextResponse.json({ debt: { id: rows[0].id } }, { status: 201 });
    }
  }

  if (d.action === "pay_debt") {
    const [debt] = await db
      .select({
        id: debts.id,
        direction: debts.direction,
        counterparty: debts.counterparty,
        principal: debts.principal,
        paidAmount: debts.paidAmount,
        settledAt: debts.settledAt,
      })
      .from(debts)
      .where(and(eq(debts.id, d.id), eq(debts.userId, user.id)))
      .limit(1);
    if (!debt) {
      return NextResponse.json(
        { error: "Catatan utang/piutang tidak ditemukan" },
        { status: 404 }
      );
    }
    if (!(await walletOwnedBy(user.id, d.walletId))) {
      return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
    }
    const remaining = Math.max(0, Number(debt.principal) - Number(debt.paidAmount));
    if (d.amount > remaining + 0.005) {
      return NextResponse.json(
        {
          error: `Nominal melebihi sisa ${debt.direction === "debt" ? "utang" : "piutang"} (${remaining.toLocaleString("id-ID")}). Pembayaran tidak dicatat.`,
        },
        { status: 400 }
      );
    }

    const isDebt = debt.direction === "debt";
    const systemCatId = await getOrCreateSystemCategory(
      user.id,
      isDebt ? "expense" : "income",
      isDebt ? SYSTEM_CATEGORIES.debtPayment : SYSTEM_CATEGORIES.receivableIncome
    );
    const paidAt = paidInstant(d.paidDate, settings.timezone);
    const merchant = isDebt
      ? `Bayar utang: ${debt.counterparty}`
      : `Terima piutang: ${debt.counterparty}`;

    // Atomik: update sisa hanya bila tidak overpay (race aman), lalu
    // transaksi dompet + riwayat pembayaran tertaut dalam statement sama.
    const runCte = (withLink: boolean) =>
      sqlClient.query(
        `WITH upd AS (
           UPDATE duitku.debts
           SET paid_amount = paid_amount + $3::numeric,
               settled_at = CASE
                 WHEN paid_amount + $3::numeric >= principal THEN $6::timestamptz
                 ELSE NULL
               END
           WHERE id = $1::uuid AND user_id = $2::uuid
             AND paid_amount + $3::numeric <= principal + 0.005
           RETURNING id, principal, paid_amount
         ),
         txn AS (
           INSERT INTO duitku.transactions
             (user_id, type, wallet_id, category_id, amount, occurred_at, merchant, note)
           SELECT $2::uuid, $7::duitku.txn_type, $4::uuid, $5::uuid,
                  $3::numeric, $6::timestamptz, $8, $9
           FROM upd
           RETURNING id
         ),
         payment AS (
           INSERT INTO duitku.debt_payments
             (user_id, debt_id, amount, wallet_id, paid_at, note${withLink ? ", transaction_id" : ""})
           SELECT $2::uuid, upd.id, $3::numeric, $4::uuid, $6::timestamptz, $9${
             withLink ? ", (SELECT id FROM txn)" : ""
           }
           FROM upd
           RETURNING id
         )
         SELECT (SELECT id FROM upd) AS debt_id,
                (SELECT paid_amount FROM upd) AS paid_amount,
                (SELECT principal FROM upd) AS principal,
                (SELECT id FROM txn) AS transaction_id`,
        [
          d.id,
          user.id,
          d.amount.toFixed(2),
          d.walletId,
          systemCatId,
          paidAt.toISOString(),
          isDebt ? "expense" : "income",
          merchant,
          d.note || null,
        ]
      );

    let rows: Record<string, unknown>[];
    try {
      rows = (await runCte(true)) as unknown as Record<string, unknown>[];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      rows = (await runCte(false)) as unknown as Record<string, unknown>[];
    }
    if (!rows[0]?.debt_id) {
      return NextResponse.json(
        { error: "Pembayaran melebihi sisa atau catatan sudah lunas. Muat ulang lalu coba lagi." },
        { status: 409 }
      );
    }
    const paidAmount = Number(rows[0].paid_amount);
    const principal = Number(rows[0].principal);
    return NextResponse.json({
      ok: true,
      paidAmount,
      remaining: Math.max(0, principal - paidAmount),
      settled: paidAmount >= principal - 0.005,
      transactionId: rows[0].transaction_id,
    });
  }

  if (d.action === "delete_debt") {
    const deleted = await db
      .delete(debts)
      .where(and(eq(debts.id, d.id), eq(debts.userId, user.id)))
      .returning({ id: debts.id });
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  if (d.action === "create_note") {
    if (d.transactionId && !(await transactionOwnedBy(user.id, d.transactionId))) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    const noteDate = d.noteDate || zonedDateString(new Date(), settings.timezone);
    try {
      const [created] = await db
        .insert(notes)
        .values({
          userId: user.id,
          title: d.title,
          body: d.body,
          noteDate,
          pinned: d.pinned,
          tags: d.tags,
          transactionId: d.transactionId || null,
        })
        .returning();
      return NextResponse.json({ note: created }, { status: 201 });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (d.pinned || d.tags.length > 0) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      const rows = await sqlClient`
        INSERT INTO duitku.notes (user_id, title, body, note_date, transaction_id)
        VALUES (${user.id}::uuid, ${d.title}, ${d.body}, ${noteDate}::date,
                ${d.transactionId || null}::uuid)
        RETURNING id, user_id, title, body, note_date, transaction_id, created_at, updated_at
      `;
      const r = rows[0];
      return NextResponse.json(
        {
          note: {
            id: r.id,
            userId: r.user_id,
            title: r.title,
            body: r.body,
            noteDate: r.note_date,
            pinned: false,
            tags: [] as string[],
            transactionId: r.transaction_id,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          },
        },
        { status: 201 }
      );
    }
  }

  if (d.action === "update_note") {
    const { id, action: _action, ...fields } = d;
    if (fields.transactionId && !(await transactionOwnedBy(user.id, fields.transactionId))) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    if (Object.keys(fields).length === 0) {
      return NextResponse.json({ error: "Tidak ada perubahan yang dikirim" }, { status: 400 });
    }
    const set = { ...fields, updatedAt: new Date() };
    try {
      const [updated] = await db
        .update(notes)
        .set(set)
        .where(and(eq(notes.id, id), eq(notes.userId, user.id)))
        .returning();
      if (!updated) {
        return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ note: updated });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (fields.pinned !== undefined || fields.tags !== undefined) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      const [updated] = await db
        .update(notes)
        .set(set)
        .where(and(eq(notes.id, id), eq(notes.userId, user.id)))
        .returning(noteFieldsLegacy);
      if (!updated) {
        return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ note: { ...updated, pinned: false, tags: [] as string[] } });
    }
  }

  if (d.action === "delete_note") {
    const deleted = await db
      .delete(notes)
      .where(and(eq(notes.id, d.id), eq(notes.userId, user.id)))
      .returning({ id: notes.id });
    if (deleted.length === 0) {
      return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Aksi tidak dikenal" }, { status: 400 });
}
