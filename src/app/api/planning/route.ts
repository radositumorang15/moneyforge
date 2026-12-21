import { NextResponse } from "next/server";
import { and, eq, desc, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bills, debts, debtPayments, notes, transactions, categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");

  if (kind === "bills") {
    const list = await db
      .select()
      .from(bills)
      .where(eq(bills.userId, user.id))
      .orderBy(asc(bills.dueDate));
    return NextResponse.json({
      bills: list.map((b) => ({ ...b, amount: Number(b.amount) })),
    });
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
    const list = await db
      .select()
      .from(notes)
      .where(eq(notes.userId, user.id))
      .orderBy(desc(notes.noteDate), desc(notes.createdAt));
    return NextResponse.json({ notes: list });
  }

  return NextResponse.json({ error: "Parameter kind wajib diisi" }, { status: 400 });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_bill"),
    name: z.string().trim().min(1).max(80),
    amount: z.number().positive(),
    dueDate: z.string(),
    frequency: z.enum(["monthly", "weekly", "yearly", "once"]).default("monthly"),
    walletId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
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
    dueDate: z.string().nullable().optional(),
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
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(5000),
    noteDate: z.string().optional(),
  }),
  z.object({
    action: z.literal("delete_note"),
    id: z.string().uuid(),
  }),
]);

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }

  const d = parsed.data;

  if (d.action === "create_bill") {
    const [created] = await db
      .insert(bills)
      .values({
        userId: user.id,
        name: d.name,
        amount: d.amount.toFixed(2),
        dueDate: d.dueDate,
        frequency: d.frequency,
        walletId: d.walletId || null,
        categoryId: d.categoryId || null,
      })
      .returning();
    return NextResponse.json({ bill: created }, { status: 201 });
  }

  if (d.action === "pay_bill") {
    const [bill] = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, d.id), eq(bills.userId, user.id)))
      .limit(1);
    if (!bill) return NextResponse.json({ error: "Tagihan tidak ditemukan" }, { status: 404 });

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
      .returning();

    await db
      .update(bills)
      .set({ paidTransactionId: txn.id, paidAt: new Date() })
      .where(eq(bills.id, bill.id));

    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_bill") {
    await db.delete(bills).where(and(eq(bills.id, d.id), eq(bills.userId, user.id)));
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
      .where(eq(debts.id, debt.id));

    return NextResponse.json({ ok: true });
  }

  if (d.action === "delete_debt") {
    await db.delete(debts).where(and(eq(debts.id, d.id), eq(debts.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  if (d.action === "create_note") {
    const [created] = await db
      .insert(notes)
      .values({
        userId: user.id,
        title: d.title,
        body: d.body,
        noteDate: d.noteDate || new Date().toISOString().slice(0, 10),
      })
      .returning();
    return NextResponse.json({ note: created }, { status: 201 });
  }

  if (d.action === "delete_note") {
    await db.delete(notes).where(and(eq(notes.id, d.id), eq(notes.userId, user.id)));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
