import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { destroySession, getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user });
}

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  currency: z.enum(["IDR", "USD", "SGD", "MYR"]).optional(),
  monthStartDay: z.number().int().min(1).max(31).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  privacyMode: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }

  const [updated] = await db
    .update(users)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      currency: users.currency,
      timezone: users.timezone,
      monthStartDay: users.monthStartDay,
      theme: users.theme,
      privacyMode: users.privacyMode,
      onboardingCompleted: users.onboardingCompleted,
    });

  return NextResponse.json({ user: { ...updated, currency: updated.currency.trim() } });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await destroySession();
  await db.delete(users).where(eq(users.id, user.id));
  return NextResponse.json({ ok: true });
}
