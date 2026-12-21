import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { wallets } from "@/db/schema";
import { getSessionUser, isMissingSchemaError, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { getWalletsWithBalances } from "@/server/services/finance";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const includeArchived = new URL(req.url).searchParams.get("archived") === "1";
  const list = await getWalletsWithBalances(user.id, includeArchived);
  return NextResponse.json({
    wallets: list.filter((w) => !w.archivedAt),
    archivedWallets: includeArchived ? list.filter((w) => w.archivedAt) : [],
  });
}

const accountNumberSchema = z
  .string()
  .trim()
  .max(34, "Nomor rekening maksimal 34 karakter")
  .regex(
    /^[0-9A-Za-z .-]*$/,
    "Nomor rekening hanya boleh berisi huruf, angka, spasi, titik, dan tanda hubung"
  )
  .nullable()
  .optional();

const createWalletSchema = z.object({
  name: z.string().trim().min(1, "Nama dompet wajib diisi").max(60),
  type: z.enum(["cash", "bank", "ewallet", "credit_card", "other"]),
  openingBalance: z.number().default(0),
  includeInTotal: z.boolean().default(true),
  creditLimit: z.number().nonnegative("Limit kartu kredit tidak boleh negatif").nullable().optional(),
  statementDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  cardLast4: z.string().max(4).nullable().optional(),
  accountNumber: accountNumberSchema,
  color: z.string().max(20).nullable().optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = createWalletSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const accountNumber = d.accountNumber?.trim() ? d.accountNumber.trim() : null;
  try {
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
        // Hanya kirim kolom bila ada nilainya, agar insert tetap jalan
        // sebelum migrasi account_number dijalankan.
        ...(accountNumber ? { accountNumber } : {}),
        color: d.color ?? "#0A0A0A",
      })
      // returning eksplisit (tanpa account_number) agar tidak crash pra-migrasi
      .returning({
        id: wallets.id,
        userId: wallets.userId,
        type: wallets.type,
        name: wallets.name,
        openingBalance: wallets.openingBalance,
        includeInTotal: wallets.includeInTotal,
        creditLimit: wallets.creditLimit,
        statementDay: wallets.statementDay,
        dueDay: wallets.dueDay,
        cardLast4: wallets.cardLast4,
        color: wallets.color,
        archivedAt: wallets.archivedAt,
        createdAt: wallets.createdAt,
      });

    return NextResponse.json({ wallet: { ...created, accountNumber } }, { status: 201 });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
