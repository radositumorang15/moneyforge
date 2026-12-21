import { NextResponse } from "next/server";
import { and, eq, isNull, isNotNull, asc, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import {
  isUuid,
  isAdjustmentCategory,
  isSystemCategory,
} from "@/server/services/ownership";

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

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const includeArchived = new URL(req.url).searchParams.get("archived") === "1";
  const list = await db
    .select()
    .from(categories)
    .where(and(eq(categories.userId, user.id), isNull(categories.archivedAt)))
    .orderBy(asc(categories.sortOrder), asc(categories.name));

  let archivedCategories: typeof list = [];
  if (includeArchived) {
    const archived = await db
      .select()
      .from(categories)
      .where(and(eq(categories.userId, user.id), isNotNull(categories.archivedAt)))
      .orderBy(asc(categories.name));
    // Kategori sistem terarsip bukan milik pengguna untuk dikelola.
    archivedCategories = archived.filter((c) => !isSystemCategory(c));
  }

  return NextResponse.json({ categories: list, archivedCategories });
}

async function validateParent(
  userId: string,
  categoryId: string | null,
  type: "income" | "expense",
  parentId: string | null
): Promise<string | null> {
  if (!parentId) return null;
  if (categoryId && parentId === categoryId) {
    return "Kategori tidak dapat menjadi induk bagi dirinya sendiri";
  }
  const [parent] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, parentId), eq(categories.userId, userId)))
    .limit(1);
  if (!parent) return "Kategori induk tidak ditemukan";
  if (parent.type !== type) {
    return "Kategori induk harus bertipe sama (pemasukan/pengeluaran)";
  }
  if (parent.archivedAt) return "Kategori induk sudah diarsipkan";
  if (parent.parentId) {
    return "Subkategori hanya satu tingkat: kategori induk tidak boleh subkategori";
  }
  if (categoryId) {
    const children = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.parentId, categoryId)))
      .limit(1);
    if (children.length > 0) {
      return "Kategori yang memiliki subkategori tidak dapat dijadikan subkategori";
    }
  }
  return null;
}

const createSchema = z.object({
  type: z.enum(["income", "expense"]),
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(50),
  icon: z.string().default("Tag"),
  color: z.string().default("#E2541B"),
  parentId: z.string().uuid().nullable().optional(),
});

const reorderSchema = z.object({
  action: z.literal("reorder"),
  ids: z.array(z.string().uuid()).min(1).max(200),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);

  if (body?.action === "reorder") {
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Data urutan tidak valid" }, { status: 400 });
    }
    const owned = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.userId, user.id));
    const ownedIds = new Set(owned.map((c) => c.id));
    if (parsed.data.ids.some((id) => !ownedIds.has(id))) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
    }
    // Satu statement: sort_order mengikuti posisi dalam daftar.
    const values = parsed.data.ids
      .map((id, i) => `('${id}'::uuid, ${i})`)
      .join(", ");
    await db.execute(
      sql.raw(
        `UPDATE duitku.categories c SET sort_order = v.ord
         FROM (VALUES ${values}) AS v(id, ord)
         WHERE c.id = v.id AND c.user_id = '${user.id}'::uuid`
      )
    );
    return NextResponse.json({ ok: true });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }
  const parentError = await validateParent(
    user.id,
    null,
    parsed.data.type,
    parsed.data.parentId ?? null
  );
  if (parentError) return NextResponse.json({ error: parentError }, { status: 400 });

  try {
    const siblings = await db
      .select({ sortOrder: categories.sortOrder })
      .from(categories)
      .where(
        and(
          eq(categories.userId, user.id),
          eq(categories.type, parsed.data.type),
          parsed.data.parentId
            ? eq(categories.parentId, parsed.data.parentId)
            : isNull(categories.parentId)
        )
      );
    const nextSort = siblings.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1;
    const [created] = await db
      .insert(categories)
      .values({
        userId: user.id,
        type: parsed.data.type,
        name: parsed.data.name,
        icon: parsed.data.icon,
        color: parsed.data.color,
        parentId: parsed.data.parentId ?? null,
        sortOrder: nextSort,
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
  parentId: z.string().uuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  archived: z.boolean().optional(),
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

  const { id, archived, ...fields } = parsed.data;
  const [existingCat] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, user.id)))
    .limit(1);
  if (!existingCat) {
    return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
  }
  if (isSystemCategory(existingCat)) {
    return NextResponse.json(
      { error: "Kategori sistem tidak dapat diubah" },
      { status: 400 }
    );
  }
  if (Object.keys(fields).length === 0 && archived === undefined) {
    return NextResponse.json({ error: "Tidak ada perubahan yang dikirim" }, { status: 400 });
  }
  if (fields.parentId !== undefined) {
    const parentError = await validateParent(
      user.id,
      id,
      existingCat.type as "income" | "expense",
      fields.parentId
    );
    if (parentError) return NextResponse.json({ error: parentError }, { status: 400 });
  }

  const set: Partial<typeof categories.$inferInsert> = { ...fields };
  if (archived !== undefined) {
    set.archivedAt = archived ? new Date() : null;
  }

  try {
    const [updated] = await db
      .update(categories)
      .set(set)
      .where(and(eq(categories.id, id), eq(categories.userId, user.id)))
      .returning();
    if (!updated) {
      return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
    }
    if (archived === true) {
      // Subkategori dari kategori terarsip dipromosikan jadi kategori utama.
      await db
        .update(categories)
        .set({ parentId: null })
        .where(and(eq(categories.userId, user.id), eq(categories.parentId, id)));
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
  if (!id || !isUuid(id)) {
    return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
  }
  const [existingCat] = await db
    .select({ name: categories.name, archivedAt: categories.archivedAt })
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, user.id)))
    .limit(1);
  if (!existingCat) {
    return NextResponse.json({ error: "Kategori tidak ditemukan" }, { status: 404 });
  }
  if (isAdjustmentCategory(existingCat) || isSystemCategory(existingCat)) {
    return NextResponse.json(
      { error: "Kategori sistem tidak dapat diarsipkan" },
      { status: 400 }
    );
  }

  await db
    .update(categories)
    .set({ archivedAt: new Date() })
    .where(and(eq(categories.id, id), eq(categories.userId, user.id)));
  await db
    .update(categories)
    .set({ parentId: null })
    .where(and(eq(categories.userId, user.id), eq(categories.parentId, id)));

  return NextResponse.json({ ok: true });
}
