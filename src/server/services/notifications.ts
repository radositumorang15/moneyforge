import { sqlClient } from "@/db";
import { isMissingSchemaError } from "@/lib/auth";
import { sendPushToUser } from "./push";

/**
 * Notifikasi in-app tersimpan dengan dedupe per pengguna (FR-N1).
 * `dedupeKey` unik per pengguna (indeks parsial di migrasi Batch C),
 * sehingga cron yang dijalankan berulang tidak membuat notifikasi dobel.
 * Pra-migrasi (kolom dedupe_key belum ada): insert biasa tanpa dedupe
 * agar fitur lama (peringatan anggaran) tetap berjalan.
 */
export type NewNotification = {
  kind: string;
  title: string;
  body: string;
  dedupeKey?: string | null;
  link?: string | null;
  /** Kirim juga sebagai web push bila VAPID + langganan tersedia. */
  push?: boolean;
};

/** Mengembalikan true bila notifikasi benar-benar baru dibuat. */
export async function createNotification(
  userId: string,
  n: NewNotification
): Promise<boolean> {
  let created = false;
  try {
    const rows = await sqlClient.query(
      `INSERT INTO duitku.notifications (user_id, kind, title, body, dedupe_key, link)
       VALUES ($1::uuid, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
       RETURNING id`,
      [userId, n.kind, n.title, n.body, n.dedupeKey ?? null, n.link ?? null]
    );
    created = rows.length > 0;
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    await sqlClient.query(
      `INSERT INTO duitku.notifications (user_id, kind, title, body)
       VALUES ($1::uuid, $2, $3, $4)`,
      [userId, n.kind, n.title, n.body]
    );
    created = true;
  }
  if (created && n.push) {
    // Push bersifat best-effort: kegagalan tidak menggagalkan job.
    await sendPushToUser(userId, {
      title: n.title,
      body: n.body,
      url: n.link ?? "/",
      tag: n.dedupeKey ?? n.kind,
    }).catch(() => ({ sent: 0, failed: 0, skipped: true }));
  }
  return created;
}
