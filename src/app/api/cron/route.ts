import crypto from "crypto";
import { NextResponse } from "next/server";
import { runCronJobs, MigrationRequiredError } from "@/server/services/cron-jobs";
import { MIGRATION_REQUIRED_MESSAGE } from "@/lib/auth";

/**
 * Endpoint cron terjadwal (Batch C). Dilindungi CRON_SECRET:
 * kirim header `Authorization: Bearer <CRON_SECRET>` atau
 * `x-cron-secret: <CRON_SECRET>`. Bila env CRON_SECRET belum diatur,
 * endpoint menolak semua permintaan (503) agar tidak terbuka publik.
 * Semua job idempoten, aman dipanggil berulang.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handle(req: Request) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    return NextResponse.json(
      {
        error:
          "CRON_SECRET belum diatur di environment server. Atur CRON_SECRET lalu jadwalkan pemanggilan endpoint ini (lihat README).",
      },
      { status: 503 }
    );
  }
  const auth = req.headers.get("authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  const provided = bearer ?? req.headers.get("x-cron-secret")?.trim() ?? null;
  if (!secretMatches(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runCronJobs(new Date());
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    if (err instanceof MigrationRequiredError) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    console.error("cron: job gagal", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Job terjadwal gagal dijalankan" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return handle(req);
}

// GET juga diterima agar layanan cron eksternal sederhana bisa memanggilnya;
// tetap wajib secret yang sama.
export async function GET(req: Request) {
  return handle(req);
}
