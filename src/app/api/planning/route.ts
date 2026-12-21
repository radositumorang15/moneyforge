import { NextResponse } from "next/server";
import { and, eq, desc, asc } from "drizzle-orm";
import { z } from "zod";
import { db, sqlClient } from "@/db";
import { bills, debts, debtPayments, notes, transactions, categories, wallets } from "@/db/schema";
import { getSessionUser, isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";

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

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");

  if (kind === "bills") {
    try {
      const list = await db
        .select()
        .from(bills)
        .where(eq(bills.userId, user.id))
        .orderBy(asc(bills.dueDate));
      return NextResponse.json({
        bills: list.map((b) => ({ ...b, amount: Number(b.amount) })),
      });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const list = await db
        .select(billFieldsLegacy)
        .from(bills)
        .where(eq(bills.userId, user.id))
        .orderBy(asc(bills.dueDate));
      return NextResponse.json({
        bills: list.map((b) => ({ ...b, amount: Number(b.amount), reminderDays: 1 })),
      });
    }
  }

  if (kind === "debts") {
    const list = await db
      .select()
      .from(debts)
      .where(eq(debts.userId, user.id))
      .orderBy(desc(debts.createdAt));
    return NextResponse.json({
      debts: list.map((d) => ({
        ...d,
        principal: Number(d.principal),
        paidAmount: Number(d.paidAmount),
      })),
    });
  }

  if (kind === "notes") {
    try {
      const list = await db
        .select()
        .from(notes)
        .where(eq(notes.userId, user.id))
        // Catatan terpin di atas, lalu yang terbaru.
        .orderBy(desc(notes.pinned), desc(notes.noteDate), desc(notes.createdAt));
      return NextResponse.json({ notes: list });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const list = await db
        .select(noteFieldsLegacy)
        .from(notes)
        .where(eq(notes.userId, user.id))
        .orderBy(desc(notes.noteDate), desc(notes.createdAt));
      return NextResponse.json({
        notes: list.map((n) => ({ ...n, pinned: false, tags: [] as string[] })),
      });
    }
  }

  return NextResponse.json({ error: "Parameter kind wajib diisi" }, { status: 400 });
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Tanggal tidak valid");

const tagsSchema = z
  .array(z.string().trim().min(1).max(30))
  .max(10, "Maksimal 10 tag")
  .transform((tags) => [...new Set(tags)]);

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_bill"),
    name: z.string().trim().min(1, "Nama tagihan wajib diisi").max(80),
    amount: z.number().positive("Nominal harus lebih dari 0"),
    dueDate: dateString,
    frequency: z.enum(["once", "weekly", "monthly", "yearly"]).default("monthly"),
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
    walletId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("delete_bill"),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal("create_debt"),
    direction: z.enum(["debt", "receivable"]),
    counterparty: z.string().trim().min(1).max(80),
    principal: z.number().positive(),
    dueDate: dateString.nullable().optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("pay_debt"),
    id: z.string().uuid(),
    amount: z.number().positive(),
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
  }),
  z.object({
    action: z.literal("update_note"),
    id: z.string().uuid(),
    title: z.string().trim().min(1, "Judul catatan wajib diisi").max(120).optional(),
    body: z.string().trim().min(1, "Isi catatan wajib diisi").max(5000).optional(),
    pinned: z.boolean().optional(),
    tags: tagsSchema.optional(),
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

async function categoryOwnedBy(userId: string, categoryId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);
  return Boolean(row);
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

  if (d.action === "create_bill") {
    if (d.walletId && !(await walletOwnedBy(user.id, d.walletId))) {
      return NextResponse.json({ error: "Dompet tidak ditemukan" }, { status: 404 });
    }
    if (d.categoryId && !(await categoryOwnedBy(user.id, d.categoryId))) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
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
      // Pra-migrasi: insert tanpa kolom reminder_days agar tidak crash.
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

    let catId = bill.categoryId;
    if (!catId) {
      const [fallback] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.userId, user.id), eq(categories.type, "expense")))
        .limit(1);
      catId = fallback?.id ?? null;
    }

    const [txn] = await db
      .insert(transactions)
      .values({
        userId: user.id,
        type: "expense",
        walletId: d.walletId,
        categoryId: catId,
        amount: bill.amount,
        occurredAt: new Date(),
        merchant: bill.name,
        note: `Pelunasan tagihan: ${bill.name}`,
      })
      .returning({ id: transactions.id });

    await db
      .update(bills)
      .set({ paidTransactionId: txn.id, paidAt: new Date() })
      .where(and(eq(bills.id, bill.id), eq(bills.userId, user.id)));

    return NextResponse.json({ ok: true });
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
    const [created] = await db
      .insert(debts)
      .values({
        userId: user.id,
        direction: d.direction,
        counterparty: d.counterparty,
        principal: d.principal.toFixed(2),
        dueDate: d.dueDate || null,
        note: d.note || null,
      })
      .returning();
    return NextResponse.json({ debt: created }, { status: 201 });
  }

  if (d.action === "pay_debt") {
    const [debt] = await db
      .select()
      .from(debts)
      .where(and(eq(debts.id, d.id), eq(debts.userId, user.id)))
      .limit(1);
    if (!debt) return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });

    await db.insert(debtPayments).values({
      userId: user.id,
      debtId: debt.id,
      amount: d.amount.toFixed(2),
      note: d.note || null,
    });

    const newPaid = Number(debt.paidAmount) + d.amount;
    const isSettled = newPaid >= Number(debt.principal);
    await db
      .update(debts)
      .set({
        paidAmount: newPaid.toFixed(2),
        settledAt: isSettled ? new Date() : null,
      })
      .where(and(eq(debts.id, debt.id), eq(debts.userId, user.id)));

    return NextResponse.json({ ok: true });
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
    const noteDate = d.noteDate || new Date().toISOString().slice(0, 10);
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
        })
        .returning();
      return NextResponse.json({ note: created }, { status: 201 });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      if (d.pinned || d.tags.length > 0) {
        return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
      }
      // Pra-migrasi: insert tanpa kolom pinned/tags agar tidak crash.
      const rows = await sqlClient`
        INSERT INTO duitku.notes (user_id, title, body, note_date)
        VALUES (${user.id}::uuid, ${d.title}, ${d.body}, ${noteDate}::date)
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

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
