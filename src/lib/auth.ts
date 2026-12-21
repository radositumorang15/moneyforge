import crypto from "crypto";
import { cookies } from "next/headers";
import { eq, and, gt, ne } from "drizzle-orm";
import { db } from "@/db";
import { users, sessions, categories } from "@/db/schema";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  normalizeDateFormat,
  type DateFormatPref,
} from "./format";
import { normalizeLanguage, type Language } from "./i18n";

export const SESSION_COOKIE_NAME = "duitku_session";
const SESSION_DAYS = 30;

export type NotificationPrefs = {
  budgetAlerts: boolean;
  billReminders: boolean;
  weeklySummary: boolean;
  monthlySummary: boolean;
  stalePriceAlerts: boolean;
  dcaReminders: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  budgetAlerts: true,
  billReminders: true,
  weeklySummary: false,
  monthlySummary: false,
  stalePriceAlerts: true,
  dcaReminders: true,
};

/** Gabungkan prefs tersimpan (mungkin parsial) dengan default. */
export function normalizeNotificationPrefs(value: unknown): NotificationPrefs {
  const v = (value ?? {}) as Partial<NotificationPrefs>;
  return {
    budgetAlerts: typeof v.budgetAlerts === "boolean" ? v.budgetAlerts : DEFAULT_NOTIFICATION_PREFS.budgetAlerts,
    billReminders: typeof v.billReminders === "boolean" ? v.billReminders : DEFAULT_NOTIFICATION_PREFS.billReminders,
    weeklySummary: typeof v.weeklySummary === "boolean" ? v.weeklySummary : DEFAULT_NOTIFICATION_PREFS.weeklySummary,
    monthlySummary: typeof v.monthlySummary === "boolean" ? v.monthlySummary : DEFAULT_NOTIFICATION_PREFS.monthlySummary,
    stalePriceAlerts: typeof v.stalePriceAlerts === "boolean" ? v.stalePriceAlerts : DEFAULT_NOTIFICATION_PREFS.stalePriceAlerts,
    dcaReminders: typeof v.dcaReminders === "boolean" ? v.dcaReminders : DEFAULT_NOTIFICATION_PREFS.dcaReminders,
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

export function verifyPassword(
  password: string,
  stored: string | null | undefined
): boolean {
  // Akun Google-only belum punya kata sandi lokal.
  if (!stored) return false;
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
  /** Email terverifikasi (pengguna lama & pra-migrasi dianggap terverifikasi). */
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  /** False untuk akun Google-only yang belum membuat kata sandi lokal. */
  hasPassword: boolean;
  dateFormat: DateFormatPref;
  language: Language;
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

type SessionRow = {
  id: string;
  email: string;
  name: string;
  currency: string;
  timezone: string;
  monthStartDay: number;
  theme: string;
  privacyMode: boolean;
  onboardingCompleted: boolean;
  notificationPrefs?: unknown;
  emailVerifiedAt?: Date | string | null;
  passwordHash?: string | null;
  dateFormat?: string | null;
  language?: string | null;
};

function toSessionUser(u: SessionRow, preMigration: boolean): SessionUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    currency: u.currency.trim(),
    timezone: u.timezone,
    monthStartDay: u.monthStartDay,
    theme: u.theme,
    privacyMode: u.privacyMode,
    onboardingCompleted: u.onboardingCompleted,
    notificationPrefs: normalizeNotificationPrefs(u.notificationPrefs),
    // Pra-migrasi kolom belum ada: pengguna lama dianggap terverifikasi
    // agar tidak terkunci banner verifikasi yang tidak bisa diselesaikan.
    emailVerified: preMigration ? true : u.emailVerifiedAt != null,
    emailVerifiedAt: u.emailVerifiedAt
      ? new Date(u.emailVerifiedAt).toISOString()
      : null,
    hasPassword: preMigration ? true : Boolean(u.passwordHash),
    dateFormat: normalizeDateFormat(u.dateFormat),
    language: normalizeLanguage(u.language),
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashToken(token);
  const where = and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()));

  try {
    const rows = await db
      .select({
        ...sessionUserFields,
        notificationPrefs: users.notificationPrefs,
        emailVerifiedAt: users.emailVerifiedAt,
        passwordHash: users.passwordHash,
        dateFormat: users.dateFormat,
        language: users.language,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(where)
      .limit(1);
    if (rows.length === 0) return null;
    // passwordHash hanya dipakai untuk hasPassword, tidak pernah keluar.
    return toSessionUser(rows[0], false);
  } catch (err) {
    // Kolom baru belum ada (migrasi belum dijalankan): sesi tetap valid,
    // preferensi memakai default dan email dianggap terverifikasi.
    if (!isMissingSchemaError(err)) throw err;
    const rows = await db
      .select(sessionUserFields)
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(where)
      .limit(1);
    if (rows.length === 0) return null;
    return toSessionUser(rows[0], true);
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export async function seedDefaultCategories(
  userId: string,
  selection?: { expense: string[]; income: string[] }
) {
  const expenseDefs = selection
    ? DEFAULT_EXPENSE_CATEGORIES.filter((c) => selection.expense.includes(c.name))
    : DEFAULT_EXPENSE_CATEGORIES;
  const incomeDefs = selection
    ? DEFAULT_INCOME_CATEGORIES.filter((c) => selection.income.includes(c.name))
    : DEFAULT_INCOME_CATEGORIES;
  const rows = [
    ...expenseDefs.map((c, idx) => ({
      userId,
      type: "expense" as const,
      name: c.name,
      icon: c.icon,
      color: c.color,
      sortOrder: idx,
    })),
    ...incomeDefs.map((c, idx) => ({
      userId,
      type: "income" as const,
      name: c.name,
      icon: c.icon,
      color: c.color,
      sortOrder: idx,
    })),
  ];
  if (rows.length > 0) {
    await db.insert(categories).values(rows).onConflictDoNothing();
  }
}
