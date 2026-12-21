import { NextResponse } from "next/server";
import { and, eq, isNull, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const list = await db
    .select()
    .from(categories)
    .where(and(eq(categories.userId, user.id), isNull(categories.archivedAt)))
    .orderBy(asc(categories.sortOrder), asc(categories.name));

  return NextResponse.json({ categories: list });
}

const createSchema = z.object({
  type: z.enum(["income", "expense"]),
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(50),
  icon: z.string().default("Tag"),
  color: z.string().default("#E2541B"),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }

  try {
    const [created] = await db
      .insert(categories)
      .values({
        userId: user.id,
        type: parsed.data.type,
        name: parsed.data.name,
        icon: parsed.data.icon,
        color: parsed.data.color,
      })
      .returning();

    return NextResponse.json({ category: created }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Kategori dengan nama tersebut sudah ada." },
      { status: 409 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  await db
    .update(categories)
    .set({ archivedAt: new Date() })
    .where(and(eq(categories.id, id), eq(categories.userId, user.id)));

  return NextResponse.json({ ok: true });
}
