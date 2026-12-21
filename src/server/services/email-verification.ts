import crypto from "crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { emailVerificationTokens, users } from "@/db/schema";
import { hashToken, isMissingSchemaError } from "@/lib/auth";
import { emailConfigured, sendEmail } from "./email";

/**
 * Verifikasi email (FR-A2).
 *
 * Perilaku yang diputuskan (aman, tidak mengunci pengguna keluar):
 * - Akun tetap bisa masuk & dipakai walau email belum terverifikasi,
 *   baik email terkonfigurasi maupun tidak. Banner pengingat tampil di
 *   aplikasi sampai terverifikasi, dengan tombol kirim ulang.
 * - Bila Resend belum dikonfigurasi (RESEND_API_KEY/EMAIL_FROM kosong),
 *   token tetap dibuat tetapi email tidak terkirim; status tampil
 *   "belum terverifikasi" dan pesan menjelaskan email belum dikonfigurasi
 *   di server. Token tidak pernah dibocorkan ke respons/log.
 * - Pengguna lama dianggap terverifikasi (backfill migrasi).
 */

export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam

export type SendVerificationResult = {
  /** Token dibuat & email terkirim. */
  sent: boolean;
  /** Email server belum dikonfigurasi sehingga tidak terkirim. */
  emailNotConfigured: boolean;
  /** Tabel token belum dimigrasi. */
  migrationRequired: boolean;
};

export function appBaseUrl(req?: Request | null): string {
  const fromEnv = process.env.APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (req) return new URL(req.url).origin;
  return "";
}

/** Buat token baru (yang lama dihapus) dan kirim email verifikasi. */
export async function sendVerificationEmail(input: {
  userId: string;
  email: string;
  req?: Request | null;
}): Promise<SendVerificationResult> {
  const token = crypto.randomBytes(32).toString("hex");
  try {
    await db
      .delete(emailVerificationTokens)
      .where(eq(emailVerificationTokens.userId, input.userId));
    await db.insert(emailVerificationTokens).values({
      userId: input.userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
    });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { sent: false, emailNotConfigured: false, migrationRequired: true };
    }
    throw err;
  }

  if (!emailConfigured()) {
    return { sent: false, emailNotConfigured: true, migrationRequired: false };
  }
  const verifyUrl = `${appBaseUrl(input.req)}/verify-email?token=${token}`;
  const result = await sendEmail({
    to: input.email,
    subject: "Verifikasi email MoneyForge Anda",
    text: [
      "Terima kasih sudah mendaftar di MoneyForge.",
      "",
      "Buka tautan berikut untuk memverifikasi alamat email Anda (berlaku 24 jam):",
      verifyUrl,
      "",
      "Akun Anda tetap bisa dipakai sebelum verifikasi; verifikasi membantu",
      "memastikan alamat email ini benar milik Anda untuk pemulihan akun.",
      "",
      "Jika Anda tidak merasa mendaftar, abaikan email ini.",
    ].join("\n"),
  });
  return {
    sent: result.sent,
    emailNotConfigured: result.skipped,
    migrationRequired: false,
  };
}

export type VerifyEmailResult =
  | { ok: true; userId: string; email: string }
  | { ok: false; reason: "invalid" | "migration" };

/** Tukar token verifikasi (sekali pakai) menjadi status terverifikasi. */
export async function verifyEmailToken(token: string): Promise<VerifyEmailResult> {
  try {
    const [row] = await db
      .select({
        id: emailVerificationTokens.id,
        userId: emailVerificationTokens.userId,
      })
      .from(emailVerificationTokens)
      .where(
        and(
          eq(emailVerificationTokens.tokenHash, hashToken(token)),
          isNull(emailVerificationTokens.usedAt),
          gt(emailVerificationTokens.expiresAt, new Date())
        )
      )
      .limit(1);
    if (!row) return { ok: false, reason: "invalid" };

    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, row.userId))
      .limit(1);
    if (!user) return { ok: false, reason: "invalid" };

    await db
      .update(users)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, row.userId));
    await db
      .update(emailVerificationTokens)
      .set({ usedAt: new Date() })
      .where(eq(emailVerificationTokens.id, row.id));
    await db
      .delete(emailVerificationTokens)
      .where(
        and(
          eq(emailVerificationTokens.userId, row.userId),
          isNull(emailVerificationTokens.usedAt)
        )
      );
    return { ok: true, userId: row.userId, email: user.email };
  } catch (err) {
    if (isMissingSchemaError(err)) return { ok: false, reason: "migration" };
    throw err;
  }
}
