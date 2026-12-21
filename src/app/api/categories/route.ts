import { NextResponse } from "next/server";
import { and, eq, isNull, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";

function isUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; depth < 5 && cur; depth++) {
    const e = cur as { code?: unknown; message?: unknown; cause?: unknown };
    if (e.code === "23505") return true;
    if (typeof e.message === "string" && /duplicate key|unique constraint/i.test(e.message)) {
      return true;
    }
    cur = e.cause;
  }
  return false;
}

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
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Kategori dengan nama tersebut sudah ada." },
        { status: 409 }
      );
    }
    throw err;
  }
}

const patchSchema = z.object({
  id: z.string().uuid("ID kategori tidak valid"),
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(50).optional(),
  icon: z.string().trim().min(1).max(50).optional(),
  color: z.string().trim().min(1).max(20).optional(),
});

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }

  const { id, ...fields } = parsed.data;
  if (Object.keys(fields).length === 0) {
    return NextResponse.json({ error: "Tidak ada perubahan yang dikirim" }, { status: 400 });
  }

  try {
    const [updated] = await db
      .update(categories)
      .set(fields)
      .where(and(eq(categories.id, id), eq(categories.userId, user.id)))
      .returning();
    if (!updated) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ category: updated });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Kategori dengan nama tersebut sudah ada. Gunakan nama lain." },
        { status: 409 }
      );
    }
    throw err;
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
