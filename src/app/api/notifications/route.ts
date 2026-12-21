import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import { getSessionUser } from "@/lib/auth";
import { selectNotifications } from "@/server/services/finance";

/** Daftar notifikasi + jumlah belum dibaca yang sebenarnya (FR-N1). */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = await selectNotifications(user.id, 50);
  return NextResponse.json(data);
}

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark_all_read") }),
  z.object({ action: z.literal("mark_read"), id: z.string().uuid() }),
]);

/**
 * Tandai notifikasi terbaca: per item ({action:"mark_read", id}) atau
 * semua ({action:"mark_all_read"}). Body kosong = tandai semua
 * (kompatibel dengan pemanggil lama).
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (body == null || (typeof body === "object" && Object.keys(body).length === 0)) {
    await sqlClient.query(
      `UPDATE duitku.notifications SET read_at = now()
       WHERE user_id = $1::uuid AND read_at IS NULL`,
      [user.id]
    );
    const data = await selectNotifications(user.id, 50);
    return NextResponse.json({ ok: true, ...data });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  }
  if (parsed.data.action === "mark_read") {
    const rows = await sqlClient.query(
      `UPDATE duitku.notifications SET read_at = COALESCE(read_at, now())
       WHERE id = $1::uuid AND user_id = $2::uuid
       RETURNING id`,
      [parsed.data.id, user.id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Notifikasi tidak ditemukan" }, { status: 404 });
    }
  } else {
    await sqlClient.query(
      `UPDATE duitku.notifications SET read_at = now()
       WHERE user_id = $1::uuid AND read_at IS NULL`,
      [user.id]
    );
  }
  const data = await selectNotifications(user.id, 50);
  return NextResponse.json({ ok: true, ...data });
}
