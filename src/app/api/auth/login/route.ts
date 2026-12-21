import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, verifyPassword } from "@/lib/auth";
import { checkAuthRateLimit, rateLimitResponse } from "@/server/services/rate-limit";
import { writeAuditLog } from "@/server/services/audit";

const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid").toLowerCase(),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const limited = await checkAuthRateLimit({
      bucket: "login",
      req,
      identifier: email,
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!limited.allowed) return rateLimitResponse(limited);
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        currency: users.currency,
        onboardingCompleted: users.onboardingCompleted,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (rows.length > 0 && !rows[0].passwordHash) {
      return NextResponse.json(
        { error: "Akun ini masuk lewat Google dan belum punya kata sandi. Gunakan tombol Masuk dengan Google, atau atur kata sandi lewat Lupa kata sandi." },
        { status: 401 }
      );
    }
    if (rows.length === 0 || !verifyPassword(password, rows[0].passwordHash)) {
      return NextResponse.json(
        { error: "Email atau kata sandi salah." },
        { status: 401 }
      );
    }

    const u = rows[0];
    await createSession(u.id);
    await writeAuditLog({
      userId: u.id,
      action: "auth.login",
      entity: "user",
      entityId: u.id,
      req,
    });

    return NextResponse.json({
      user: {
        id: u.id,
        email: u.email,
        name: u.name,
        currency: u.currency.trim(),
        onboardingCompleted: u.onboardingCompleted,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Gagal masuk. Coba lagi." }, { status: 500 });
  }
}
