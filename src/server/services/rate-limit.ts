import { NextResponse } from "next/server";
import { sqlClient } from "@/db";
import { isMissingSchemaError } from "@/lib/auth";
import {
  clientIpFromHeaders,
  decideRateLimit,
  hitRateLimitMemory,
  type RateLimitDecision,
} from "@/lib/rate-limit";

/**
 * Rate limiting endpoint auth: tabel DB `rate_limit_hits` dipakai bila
 * tersedia agar batas berlaku global antar instance serverless; bila
 * tabel belum dimigrasi (atau DB error), jatuh ke in-memory per instance.
 * Batas in-memory tidak seketat DB, tetapi tetap menahan brute-force.
 */
export async function checkAuthRateLimit(input: {
  /** Nama bucket, mis. "login", "register", "forgot-password". */
  bucket: string;
  req: Request;
  /** Pembeda tambahan, mis. email yang dicoba. */
  identifier?: string | null;
  limit: number;
  windowMs: number;
}): Promise<RateLimitDecision> {
  const ip = clientIpFromHeaders(input.req.headers);
  const key = `${input.bucket}:${ip}:${(input.identifier ?? "").toLowerCase()}`;
  const now = Date.now();
  try {
    const rows = (await sqlClient.query(
      `SELECT extract(epoch from created_at) * 1000 AS ts
       FROM duitku.rate_limit_hits
       WHERE bucket_key = $1
         AND created_at > now() - ($2::int * interval '1 millisecond')
       ORDER BY created_at ASC
       LIMIT 200`,
      [key, input.windowMs]
    )) as unknown as { ts: string }[];
    const hits = rows.map((r) => Number(r.ts));
    const decision = decideRateLimit(hits, input.limit, input.windowMs, now);
    if (decision.allowed) {
      await sqlClient.query(
        `INSERT INTO duitku.rate_limit_hits (bucket_key) VALUES ($1)`,
        [key]
      );
      // Pembersihan sesekali agar tabel tidak tumbuh tanpa batas.
      if (Math.random() < 0.02) {
        await sqlClient
          .query(
            `DELETE FROM duitku.rate_limit_hits WHERE created_at < now() - interval '2 days'`
          )
          .catch(() => {});
      }
    }
    return decision;
  } catch (err) {
    if (!isMissingSchemaError(err)) {
      console.error(
        "rate_limit_hits gagal, memakai in-memory:",
        err instanceof Error ? err.message : err
      );
    }
    return hitRateLimitMemory(key, input.limit, input.windowMs, now);
  }
}

export function rateLimitResponse(decision: RateLimitDecision): NextResponse {
  return NextResponse.json(
    {
      error: `Terlalu banyak percobaan. Coba lagi dalam ${decision.retryAfterSec} detik.`,
    },
    {
      status: 429,
      headers: { "Retry-After": String(decision.retryAfterSec) },
    }
  );
}
