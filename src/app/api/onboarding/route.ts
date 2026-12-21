import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, sqlClient } from "@/db";
import { users, wallets, portfolios } from "@/db/schema";
import { getSessionUser, seedDefaultCategories } from "@/lib/auth";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "@/lib/format";

const onboardingSchema = z.object({
  currency: z.enum(["IDR", "USD", "SGD", "MYR"]).default("IDR"),
  monthStartDay: z.number().int().min(1).max(28).default(1),
  walletName: z.string().trim().min(1, "Nama dompet wajib diisi").max(60),
  walletType: z.enum(["cash", "bank", "ewallet", "credit_card", "other"]).default("bank"),
  openingBalance: z.number().min(0).default(0),
  // Kategori bawaan yang dipilih pengguna (FR-A3). Tidak dikirim =
  // semua kategori bawaan; array kosong = tidak ada kategori bawaan.
  expenseCategories: z.array(z.string().max(60)).max(20).optional(),
  incomeCategories: z.array(z.string().max(60)).max(20).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
        { status: 400 }
      );
    }

    const {
      currency, monthStartDay, walletName, walletType, openingBalance,
      expenseCategories, incomeCategories,
    } = parsed.data;

    // Kategori bawaan sesuai pilihan pengguna (idempoten).
    // Nama divalidasi terhadap daftar bawaan agar tidak bisa menyisipkan
    // kategori arbitrer lewat onboarding.
    if (expenseCategories === undefined && incomeCategories === undefined) {
      await seedDefaultCategories(user.id);
    } else {
      const expNames = new Set(DEFAULT_EXPENSE_CATEGORIES.map((c) => c.name));
      const incNames = new Set(DEFAULT_INCOME_CATEGORIES.map((c) => c.name));
      const chosenExp = (expenseCategories ?? []).filter((n) => expNames.has(n));
      const chosenInc = (incomeCategories ?? []).filter((n) => incNames.has(n));
      await seedDefaultCategories(user.id, {
        expense: chosenExp,
        income: chosenInc,
      });
    }

    // Dompet pertama: hanya buat bila user belum punya dompet, agar
    // percobaan ulang onboarding tidak menggandakan dompet.
    // Insert raw SQL hanya kolom lama: insert Drizzle menyebut kolom baru
    // account_number (placeholder default) sehingga gagal 500 sebelum
    // migrasi database dijalankan.
    const existingWallets = await db
      .select({ id: wallets.id })
      .from(wallets)
      .where(eq(wallets.userId, user.id))
      .limit(1);

    if (existingWallets.length === 0) {
      const cardLast4 = String(Math.floor(1000 + Math.random() * 9000));
      await sqlClient`
        INSERT INTO duitku.wallets
          (user_id, type, name, opening_balance, include_in_total, card_last4)
        VALUES
          (${user.id}::uuid, ${walletType}::duitku.wallet_type, ${walletName},
           ${openingBalance.toFixed(2)}, true, ${cardLast4})
      `;
    }

    // Portofolio bawaan (idempoten).
    const existingPortfolios = await db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(eq(portfolios.userId, user.id))
      .limit(1);

    if (existingPortfolios.length === 0) {
      await sqlClient`
        INSERT INTO duitku.portfolios (user_id, name, broker)
        VALUES (${user.id}::uuid, 'Portofolio Utama', 'Umum')
      `;
    }

    // Tandai selesai TERAKHIR: bila langkah di atas gagal, user tetap di
    // onboarding dan bisa mencoba lagi tanpa keadaan setengah jadi.
    await db
      .update(users)
      .set({
        currency,
        monthStartDay,
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Onboarding error:", err);
    return NextResponse.json(
      { error: "Gagal menyelesaikan pengaturan awal. Coba lagi." },
      { status: 500 }
    );
  }
}
