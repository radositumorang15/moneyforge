import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { isValidTimezone } from "@/lib/period";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  destroySession,
  verifyPassword,
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
  normalizeNotificationPrefs,
  DEFAULT_NOTIFICATION_PREFS,
} from "@/lib/auth";
import { writeAuditLog } from "@/server/services/audit";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  // user sudah menyertakan notificationPrefs dari getSessionUser.
  return NextResponse.json({ user });
}

const notificationPrefsSchema = z.object({
  budgetAlerts: z.boolean(),
  billReminders: z.boolean(),
  weeklySummary: z.boolean(),
  monthlySummary: z.boolean(),
  stalePriceAlerts: z.boolean(),
  dcaReminders: z.boolean(),
});

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  currency: z.enum(["IDR", "USD", "SGD", "MYR"]).optional(),
  monthStartDay: z
    .number()
    .int()
    .min(1, "Tanggal awal bulan minimal 1")
    .max(28, "Tanggal awal bulan maksimal 28 agar semua bulan memilikinya")
    .optional(),
  timezone: z
    .string()
    .refine(isValidTimezone, "Zona waktu tidak valid")
    .optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  privacyMode: z.boolean().optional(),
  dateFormat: z.enum(["dd MMM yyyy", "dd/mm/yyyy"]).optional(),
  language: z.enum(["id", "en"]).optional(),
  // Boleh parsial; field yang tidak dikirim dipertahankan dari nilai saat ini.
  notificationPrefs: notificationPrefsSchema.partial().optional(),
});

const userFields = {
  id: users.id,
  email: users.email,
  name: users.name,
  currency: users.currency,
  timezone: users.timezone,
  monthStartDay: users.monthStartDay,
  theme: users.theme,
  privacyMode: users.privacyMode,
  onboardingCompleted: users.onboardingCompleted,
};

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const { notificationPrefs, ...rest } = parsed.data;
  const set: Partial<typeof users.$inferInsert> = { ...rest, updatedAt: new Date() };
  if (notificationPrefs !== undefined) {
    set.notificationPrefs = { ...user.notificationPrefs, ...notificationPrefs };
  }

  try {
    await db.update(users).set(set).where(eq(users.id, user.id));
    await writeAuditLog({
      userId: user.id,
      action: "settings.update",
      entity: "user",
      entityId: user.id,
      metadata: { fields: Object.keys(parsed.data) },
      req,
    });
    const fresh = await getSessionUser();
    return NextResponse.json({ user: fresh ?? user });
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    if (
      notificationPrefs !== undefined ||
      parsed.data.dateFormat !== undefined ||
      parsed.data.language !== undefined
    ) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    // Pra-migrasi: field lama tetap bisa diubah, prefs memakai default.
    const [updated] = await db
      .update(users)
      .set(set)
      .where(eq(users.id, user.id))
      .returning(userFields);
    return NextResponse.json({
      user: {
        ...user,
        ...updated,
        currency: updated.currency.trim(),
        notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
      },
    });
  }
}

const deleteSchema = z.object({
  // Boleh kosong hanya untuk akun Google-only tanpa kata sandi lokal.
  password: z.string().max(200).optional().default(""),
});

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Kata sandi wajib diisi" },
      { status: 400 }
    );
  }
  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row || (row.passwordHash && !verifyPassword(parsed.data.password, row.passwordHash))) {
    return NextResponse.json(
      { error: "Kata sandi salah. Akun tidak dihapus." },
      { status: 403 }
    );
  }

  // Audit ditulis sebelum hapus; audit_log tanpa FK agar tetap tersimpan.
  await writeAuditLog({
    userId: user.id,
    action: "auth.account_deleted",
    entity: "user",
    entityId: user.id,
    metadata: { email: user.email },
    req,
  });
  await db.delete(users).where(eq(users.id, user.id));
  await destroySession().catch(() => {});
  return NextResponse.json({ ok: true });
}
