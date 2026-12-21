import webpush from "web-push";
import { sqlClient } from "@/db";
import { isMissingSchemaError } from "@/lib/auth";

/**
 * Web Push (FR-N2) via protokol standar + VAPID.
 * Membutuhkan env VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, dan opsional
 * VAPID_SUBJECT (mailto: atau URL). Tanpa env tersebut push dilewati
 * dan statusnya dilaporkan apa adanya ke UI/hasil cron.
 * Buat pasangan kunci: `npx web-push generate-vapid-keys`.
 */
export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

export function pushConfigured(): boolean {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

let vapidReady = false;
function ensureVapid(): boolean {
  if (!pushConfigured()) return false;
  if (!vapidReady) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com",
      process.env.VAPID_PUBLIC_KEY!.trim(),
      process.env.VAPID_PRIVATE_KEY!.trim()
    );
    vapidReady = true;
  }
  return true;
}

export type PushResult = { sent: number; failed: number; skipped: boolean };

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<PushResult> {
  if (!ensureVapid()) return { sent: 0, failed: 0, skipped: true };
  let subs: Record<string, unknown>[];
  try {
    subs = (await sqlClient.query(
      `SELECT id, endpoint, p256dh, auth FROM duitku.push_subscriptions
       WHERE user_id = $1::uuid`,
      [userId]
    )) as unknown as Record<string, unknown>[];
  } catch (err) {
    if (isMissingSchemaError(err)) return { sent: 0, failed: 0, skipped: true };
    throw err;
  }
  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: String(sub.endpoint),
          keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) },
        },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 24 }
      );
      sent++;
    } catch (err) {
      failed++;
      const status = (err as { statusCode?: number })?.statusCode;
      // Langganan kedaluwarsa/dicabut: hapus agar tidak dicoba terus.
      if (status === 404 || status === 410) {
        await sqlClient
          .query(`DELETE FROM duitku.push_subscriptions WHERE id = $1::uuid`, [
            String(sub.id),
          ])
          .catch(() => {});
      }
    }
  }
  return { sent, failed, skipped: false };
}
