import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, sqlClient } from "@/db";
import { users } from "@/db/schema";
import {
  createSession,
  hashPassword,
  seedDefaultCategories,
  isMissingSchemaError,
} from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  email: z.string().trim().email("Email tidak valid").toLowerCase(),
  password: z.string().min(6, "Kata sandi minimal 6 karakter").max(128),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
        { status: 400 }
      );
    }

    const { name, email, password } = parsed.data;
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "Email sudah terdaftar. Silakan masuk." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    let created: {
      id: string;
      email: string;
      name: string;
      onboardingCompleted: boolean;
    };
    try {
      [created] = await db
        .insert(users)
        .values({
          name,
          email,
          passwordHash,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          onboardingCompleted: users.onboardingCompleted,
        });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      // Pra-migrasi notification_prefs: insert tanpa menyebut kolom baru.
      const rows = await sqlClient`
        INSERT INTO duitku.users (name, email, password_hash)
        VALUES (${name}, ${email}, ${passwordHash})
        RETURNING id, email, name, onboarding_completed
      `;
      const r = rows[0];
      created = {
        id: String(r.id),
        email: String(r.email),
        name: String(r.name),
        onboardingCompleted: Boolean(r.onboarding_completed),
      };
    }

    await seedDefaultCategories(created.id);
    await createSession(created.id);

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Gagal membuat akun. Coba lagi." },
      { status: 500 }
    );
  }
}
