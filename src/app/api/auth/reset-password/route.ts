import { NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, passwordResetTokens } from "@/db/schema";
import {
  hashPassword,
  hashToken,
  revokeAllSessions,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";
import { writeAuditLog } from "@/server/services/audit";

const schema = z.object({
  token: z.string().trim().min(1, "Token wajib diisi"),
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(200),
});

const INVALID_TOKEN_MESSAGE =
  "Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru dari halaman lupa kata sandi.";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const limited = await checkAuthRateLimit({
    bucket: "reset-password",
    req,
    limit: 10,
    windowMs: 60 * 60 * 1000,
  });
  if (!limited.allowed) return rateLimitResponse(limited);

  const { token, password } = parsed.data;
  const tokenHash = hashToken(token);

  try {
    const [row] = await db
      .select({ id: passwordResetTokens.id, userId: passwordResetTokens.userId })
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: INVALID_TOKEN_MESSAGE }, { status: 400 });
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(password), updatedAt: new Date() })
      .where(eq(users.id, row.userId));

    // Tandai token terpakai dan hapus token lain milik user ini.
    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, row.id));
    await db
      .delete(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.userId, row.userId),
          isNull(passwordResetTokens.usedAt)
        )
      );

    // Semua sesi lama dicabut; user harus masuk lagi dengan kata sandi baru.
    await revokeAllSessions(row.userId);
    await writeAuditLog({
      userId: row.userId,
      action: "auth.password_reset",
      entity: "user",
      entityId: row.userId,
      req,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
