import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, passwordResetTokens } from "@/db/schema";
import { hashToken } from "@/lib/auth";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";

const schema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

// Respons generik yang sama persis, apa pun hasilnya, agar tidak
// membocorkan apakah email terdaftar atau tidak.
const GENERIC_MESSAGE =
  "Jika email tersebut terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim. Periksa kotak masuk (dan folder spam) Anda.";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 jam

async function sendResetEmail(to: string, resetUrl: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    // Email belum dikonfigurasi: jangan bocorkan token ke respons/log.
    // Lihat README/.env.example untuk konfigurasi RESEND_API_KEY & EMAIL_FROM.
    console.warn(
      "forgot-password: RESEND_API_KEY/EMAIL_FROM belum diatur, email reset tidak dikirim."
    );
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject: "Atur ulang kata sandi MoneyForge Anda",
      text: [
        "Kami menerima permintaan untuk mengatur ulang kata sandi akun MoneyForge Anda.",
        "",
        `Buka tautan berikut untuk membuat kata sandi baru (berlaku 1 jam):`,
        resetUrl,
        "",
        "Jika Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.",
      ].join("\n"),
      html: [
        "<p>Kami menerima permintaan untuk mengatur ulang kata sandi akun MoneyForge Anda.</p>",
        `<p><a href="${resetUrl}">Atur ulang kata sandi</a> (tautan berlaku 1 jam).</p>`,
        "<p>Jika Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.</p>",
      ].join(""),
    }),
  });
  if (!res.ok) {
    // Jangan sertakan token/URL di log.
    console.error(`forgot-password: pengiriman email gagal (status ${res.status}).`);
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  // Email tidak valid pun dibalas generik yang sama.
  if (!parsed.success) {
    return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
  }

  const limited = await checkAuthRateLimit({
    bucket: "forgot-password",
    req,
    identifier: parsed.data.email,
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (!limited.allowed) return rateLimitResponse(limited);

  try {
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (user) {
      const token = crypto.randomBytes(32).toString("hex");
      // Hapus token lama agar hanya tautan terbaru yang berlaku.
      await db
        .delete(passwordResetTokens)
        .where(eq(passwordResetTokens.userId, user.id));
      await db.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash: hashToken(token), // simpan hash SHA-256, bukan token mentah
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      });

      const appUrl = (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
      const resetUrl = `${appUrl}/reset-password?token=${token}`;
      await sendResetEmail(user.email, resetUrl);
    }
  } catch (err) {
    // Tetap balas generik (termasuk bila tabel token belum dimigrasi);
    // detail hanya di log server, tanpa token.
    console.error("forgot-password error:", err instanceof Error ? err.message : err);
  }

  return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
}
