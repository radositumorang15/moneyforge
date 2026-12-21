import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { vapidPublicKey, pushConfigured, sendPushToUser } from "@/server/services/push";

/**
 * Langganan Web Push (FR-N2).
 * GET: status konfigurasi VAPID + kunci publik + jumlah perangkat.
 * POST subscribe/unsubscribe/test.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let subscriptions = 0;
  let migrationRequired = false;
  try {
    const rows = (await sqlClient.query(
      `SELECT count(*)::int AS c FROM duitku.push_subscriptions WHERE user_id = $1::uuid`,
      [user.id]
    )) as unknown as { c: number }[];
    subscriptions = Number(rows[0]?.c ?? 0);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    migrationRequired = true;
  }
  return NextResponse.json({
    configured: pushConfigured(),
    publicKey: vapidPublicKey(),
    subscriptions,
    migrationRequired,
  });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("subscribe"),
    endpoint: z.string().url().max(2000),
    keys: z.object({
      p256dh: z.string().min(1).max(500),
      auth: z.string().min(1).max(500),
    }),
  }),
  z.object({ action: z.literal("unsubscribe"), endpoint: z.string().url().max(2000) }),
  z.object({ action: z.literal("test") }),
]);

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data langganan tidak valid" }, { status: 400 });
  }
  const d = parsed.data;
  try {
    if (d.action === "subscribe") {
      if (!pushConfigured()) {
        return NextResponse.json(
          {
            error:
              "Notifikasi push belum dikonfigurasi server (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY). Lihat README.",
          },
          { status: 503 }
        );
      }
      // Endpoint unik global: perangkat yang sama berpindah akun akan
      // ditautkan ke pengguna yang terakhir berlangganan.
      await sqlClient.query(
        `INSERT INTO duitku.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
         VALUES ($1::uuid, $2, $3, $4, $5)
         ON CONFLICT (endpoint) DO UPDATE
           SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
               auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent,
               last_seen_at = now()`,
        [
          user.id,
          d.endpoint,
          d.keys.p256dh,
          d.keys.auth,
          req.headers.get("user-agent")?.slice(0, 300) ?? null,
        ]
      );
      return NextResponse.json({ ok: true }, { status: 201 });
    }
    if (d.action === "unsubscribe") {
      await sqlClient.query(
        `DELETE FROM duitku.push_subscriptions
         WHERE endpoint = $1 AND user_id = $2::uuid`,
        [d.endpoint, user.id]
      );
      return NextResponse.json({ ok: true });
    }
    // test
    if (!pushConfigured()) {
      return NextResponse.json(
        { error: "Notifikasi push belum dikonfigurasi server (VAPID)." },
        { status: 503 }
      );
    }
    const result = await sendPushToUser(user.id, {
      title: "MoneyForge",
      body: "Notifikasi push aktif di perangkat ini.",
      url: "/",
      tag: "push-test",
    });
    if (result.sent === 0) {
      return NextResponse.json(
        { error: "Belum ada perangkat berlangganan atau pengiriman gagal.", ...result },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
