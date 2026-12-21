import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getSessionUser,
  hashPassword,
  verifyPassword,
  revokeOtherSessions,
} from "@/lib/auth";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";
import { writeAuditLog } from "@/server/services/audit";

const schema = z.object({
  // Boleh kosong hanya untuk akun Google-only yang belum punya kata sandi.
  currentPassword: z.string().max(200).optional().default(""),
  newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter").max(200),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const limited = await checkAuthRateLimit({
    bucket: "change-password",
    req,
    identifier: user.email,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!limited.allowed) return rateLimitResponse(limited);

  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword && newPassword === currentPassword) {
    return NextResponse.json(
      { error: "Kata sandi baru harus berbeda dari kata sandi saat ini." },
      { status: 400 }
    );
  }

  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (row.passwordHash && !verifyPassword(currentPassword, row.passwordHash)) {
    return NextResponse.json({ error: "Kata sandi saat ini salah." }, { status: 401 });
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
    .where(eq(users.id, user.id));

  // Sesi di perangkat lain dicabut; sesi saat ini tetap aktif.
  await revokeOtherSessions(user.id);
  await writeAuditLog({
    userId: user.id,
    action: "auth.password_changed",
    entity: "user",
    entityId: user.id,
    req,
  });

  return NextResponse.json({ ok: true });
}
