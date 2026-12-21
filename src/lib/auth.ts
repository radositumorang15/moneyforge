import crypto from "crypto";
import { cookies } from "next/headers";
import { eq, and, gt, ne } from "drizzle-orm";
import { db } from "@/db";
import { users, sessions, categories } from "@/db/schema";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "./format";

export const SESSION_COOKIE_NAME = "duitku_session";
const SESSION_DAYS = 30;

export type NotificationPrefs = {
  budgetAlerts: boolean;
  billReminders: boolean;
  weeklySummary: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  budgetAlerts: true,
  billReminders: true,
  weeklySummary: false,
};

/** Gabungkan prefs tersimpan (mungkin parsial) dengan default. */
export function normalizeNotificationPrefs(value: unknown): NotificationPrefs {
  const v = (value ?? {}) as Partial<NotificationPrefs>;
  return {
    budgetAlerts: typeof v.budgetAlerts === "boolean" ? v.budgetAlerts : DEFAULT_NOTIFICATION_PREFS.budgetAlerts,
    billReminders: typeof v.billReminders === "boolean" ? v.billReminders : DEFAULT_NOTIFICATION_PREFS.billReminders,
    weeklySummary: typeof v.weeklySummary === "boolean" ? v.weeklySummary : DEFAULT_NOTIFICATION_PREFS.weeklySummary,
  };
}

export const MIGRATION_REQUIRED_MESSAGE =
  "Fitur ini membutuhkan migrasi database terbaru. Jalankan `npx tsx src/db/migrate.ts` lalu coba lagi.";

/**
 * True bila error Postgres disebabkan kolom/tabel baru yang belum ada
 * (kode 42703 undefined_column / 42P01 undefined_table), mis. kode baru
 * ter-deploy sebelum migrasi dijalankan.
 */
export function isMissingSchemaError(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; depth < 5 && cur; depth++) {
    const e = cur as { code?: unknown; message?: unknown; cause?: unknown };
    if (e.code === "42703" || e.code === "42P01") return true;
    if (
      typeof e.message === "string" &&
      /(column|relation) "?[\w.]+"? does not exist/.test(e.message)
    ) {
      return true;
    }
    cur = e.cause;
  }
  return false;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const tokenHash = hashToken(token);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/** Cabut semua sesi user kecuali sesi yang sedang dipakai (cookie saat ini). */
export async function revokeOtherSessions(userId: string) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashToken(token))));
  } else {
    await db.delete(sessions).where(eq(sessions.userId, userId));
  }
}

/** Cabut seluruh sesi user (mis. setelah reset kata sandi). */
export async function revokeAllSessions(userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  currency: string;
  timezone: string;
  monthStartDay: number;
  theme: string;
  privacyMode: boolean;
  onboardingCompleted: boolean;
  notificationPrefs: NotificationPrefs;
};

const sessionUserFields = {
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

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashToken(token);
  const where = and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()));

  try {
    const rows = await db
      .select({ ...sessionUserFields, notificationPrefs: users.notificationPrefs })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(where)
      .limit(1);
    if (rows.length === 0) return null;
    const u = rows[0];
    return {
      ...u,
      currency: u.currency.trim(),
      notificationPrefs: normalizeNotificationPrefs(u.notificationPrefs),
    };
  } catch (err) {
    // Kolom notification_prefs belum ada (migrasi belum dijalankan):
    // sesi tetap valid, prefs memakai default.
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select(sessionUserFields)
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(where)
      .limit(1);
    if (rows.length === 0) return null;
    const u = rows[0];
    return {
      ...u,
      currency: u.currency.trim(),
      notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
    };
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export async function seedDefaultCategories(userId: string) {
  const rows = [
    ...DEFAULT_EXPENSE_CATEGORIES.map((c, idx) => ({
      userId,
      type: "expense" as const,
      name: c.name,
      icon: c.icon,
      color: c.color,
      sortOrder: idx,
    })),
    ...DEFAULT_INCOME_CATEGORIES.map((c, idx) => ({
      userId,
      type: "income" as const,
      name: c.name,
      icon: c.icon,
      color: c.color,
      sortOrder: idx,
    })),
  ];
  await db.insert(categories).values(rows).onConflictDoNothing();
}
