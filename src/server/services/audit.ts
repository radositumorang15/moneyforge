import { sqlClient } from "@/db";
import { isMissingSchemaError } from "@/lib/auth";
import { clientIpFromHeaders } from "@/lib/rate-limit";

/**
 * Catat perubahan penting ke duitku.audit_log (best-effort: kegagalan
 * audit tidak boleh menggagalkan aksi utama; pra-migrasi dilewati).
 * JANGAN sertakan kata sandi/token di metadata.
 */
export async function writeAuditLog(input: {
  userId: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  req?: Request | null;
}): Promise<void> {
  try {
    await sqlClient.query(
      `INSERT INTO duitku.audit_log (user_id, action, entity, entity_id, metadata, ip)
       VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6)`,
      [
        input.userId,
        input.action,
        input.entity ?? null,
        input.entityId ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
        input.req ? clientIpFromHeaders(input.req.headers) : null,
      ]
    );
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.error("audit_log gagal:", err instanceof Error ? err.message : err);
    }
  }
}
