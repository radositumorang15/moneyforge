import { NextResponse } from "next/server";
import { z } from "zod";
import { MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";
import { verifyEmailToken } from "@/server/services/email-verification";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";
import { writeAuditLog } from "@/server/services/audit";

const schema = z.object({ token: z.string().min(16).max(256) });

export async function POST(req: Request) {
  const limited = await checkAuthRateLimit({
    bucket: "verify-email",
    req,
    limit: 20,
    windowMs: 60 * 60 * 1000,
  });
  if (!limited.allowed) return rateLimitResponse(limited);

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tautan verifikasi tidak valid. Minta tautan baru dari banner di aplikasi atau halaman Pengaturan." },
      { status: 400 }
    );
  }
  const result = await verifyEmailToken(parsed.data.token);
  if (!result.ok) {
    if (result.reason === "migration") {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    return NextResponse.json(
      { error: "Tautan verifikasi tidak valid atau sudah kedaluwarsa. Minta tautan baru dari banner di aplikasi atau halaman Pengaturan." },
      { status: 400 }
    );
  }
  await writeAuditLog({
    userId: result.userId,
    action: "auth.email_verified",
    entity: "user",
    entityId: result.userId,
    req,
  });
  return NextResponse.json({ ok: true, email: result.email });
}
