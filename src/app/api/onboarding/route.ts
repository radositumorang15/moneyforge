import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, wallets, portfolios } from "@/db/schema";
import { getSessionUser, seedDefaultCategories } from "@/lib/auth";

const onboardingSchema = z.object({
  currency: z.enum(["IDR", "USD", "SGD", "MYR"]).default("IDR"),
  monthStartDay: z.number().int().min(1).max(31).default(1),
  walletName: z.string().trim().min(1, "Nama dompet wajib diisi").max(60),
  walletType: z.enum(["cash", "bank", "ewallet", "credit_card", "other"]).default("bank"),
  openingBalance: z.number().min(0).default(0),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = onboardingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const { currency, monthStartDay, walletName, walletType, openingBalance } = parsed.data;

  await db
    .update(users)
    .set({
      currency,
      monthStartDay,
      onboardingCompleted: true,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  await db.insert(wallets).values({
    userId: user.id,
    name: walletName,
    type: walletType,
    openingBalance: openingBalance.toFixed(2),
    includeInTotal: true,
    cardLast4: String(Math.floor(1000 + Math.random() * 9000)),
  });

  await seedDefaultCategories(user.id);

  // Create default portfolio
  const existingPortfolios = await db
    .select({ id: portfolios.id })
    .from(portfolios)
    .where(eq(portfolios.userId, user.id))
    .limit(1);

  if (existingPortfolios.length === 0) {
    await db.insert(portfolios).values({
      userId: user.id,
      name: "Portofolio Utama",
      broker: "Umum",
    });
  }

  return NextResponse.json({ ok: true });
}
