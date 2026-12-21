import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { wallets } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await getWalletsWithBalances(user.id);
  return NextResponse.json({ wallets: list });
}

const createWalletSchema = z.object({
  name: z.string().trim().min(1, "Nama dompet wajib diisi").max(60),
  type: z.enum(["cash", "bank", "ewallet", "credit_card", "other"]),
  openingBalance: z.number().default(0),
  includeInTotal: z.boolean().default(true),
  creditLimit: z.number().nullable().optional(),
  statementDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  cardLast4: z.string().max(4).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = createWalletSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const [created] = await db
    .insert(wallets)
    .values({
      userId: user.id,
      name: d.name,
      type: d.type,
      openingBalance: d.openingBalance.toFixed(2),
      includeInTotal: d.includeInTotal,
      creditLimit: d.creditLimit != null ? d.creditLimit.toFixed(2) : null,
      statementDay: d.statementDay ?? null,
      dueDay: d.dueDay ?? null,
      cardLast4: d.cardLast4 || String(Math.floor(1000 + Math.random() * 9000)),
      color: d.color ?? "#0A0A0A",
    })
    .returning();

  return NextResponse.json({ wallet: created }, { status: 201 });
}
