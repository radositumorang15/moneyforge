import { NextResponse } from "next/server";
import { getSessionUser, MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { sendVerificationEmail } from "@/server/services/email-verification";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";

/** Kirim ulang email verifikasi untuk pengguna yang sedang masuk. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const limited = await checkAuthRateLimit({
    bucket: "resend-verification",
    req,
    identifier: user.email,
    limit: 3,
    windowMs: 60 * 60 * 1000,
  });
  if (!limited.allowed) return rateLimitResponse(limited);

  if (user.emailVerified) {
    return NextResponse.json({ ok: true, alreadyVerified: true, message: "Email Anda sudah terverifikasi." });
  }
  const result = await sendVerificationEmail({ userId: user.id, email: user.email, req });
  if (result.migrationRequired) {
    return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
  }
  if (result.emailNotConfigured) {
    return NextResponse.json({
      ok: true,
      sent: false,
      emailNotConfigured: true,
      message:
        "Email verifikasi belum bisa dikirim karena layanan email (Resend) belum dikonfigurasi di server. Akun Anda tetap bisa dipakai; status email belum terverifikasi sampai tautan verifikasi dibuka.",
    });
  }
  if (!result.sent) {
    return NextResponse.json(
      { error: "Email verifikasi gagal dikirim. Coba lagi beberapa saat." },
      { status: 502 }
    );
  }
  return NextResponse.json({
    ok: true,
    sent: true,
    message: `Tautan verifikasi telah dikirim ke ${user.email}. Periksa kotak masuk (dan folder spam); tautan berlaku 24 jam.`,
  });
}
