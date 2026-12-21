import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  destroySession,
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
  normalizeNotificationPrefs,
  DEFAULT_NOTIFICATION_PREFS,
} from "@/lib/auth";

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
});

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  currency: z.enum(["IDR", "USD", "SGD", "MYR"]).optional(),
  monthStartDay: z.number().int().min(1).max(31).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  privacyMode: z.boolean().optional(),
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
    const [updated] = await db
      .update(users)
      .set(set)
      .where(eq(users.id, user.id))
      .returning({ ...userFields, notificationPrefs: users.notificationPrefs });

    return NextResponse.json({
      user: {
        ...updated,
        currency: updated.currency.trim(),
        notificationPrefs: normalizeNotificationPrefs(updated.notificationPrefs),
      },
    });
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    if (notificationPrefs !== undefined) {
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
        ...updated,
        currency: updated.currency.trim(),
        notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
      },
    });
  }
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await destroySession();
  await db.delete(users).where(eq(users.id, user.id));
  return NextResponse.json({ ok: true });
}
