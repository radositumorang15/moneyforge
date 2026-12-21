import { NextResponse, type NextRequest } from "next/server";
import { clientIpFromHeaders, hitRateLimitMemory } from "@/lib/rate-limit";

/**
 * Lapis kedua CSRF + rate limit generik untuk API tulis (Batch E).
 *
 * - Cookie sesi SameSite=Lax adalah lapis pertama; di sini Origin/Referer
 *   mutasi (POST/PUT/PATCH/DELETE) wajib se-origin bila headernya ada,
 *   dan Sec-Fetch-Site: cross-site ditolak.
 * - /api/cron dikecualikan: diautentikasi CRON_SECRET (bukan cookie),
 *   dipanggil server-ke-server tanpa Origin.
 * - Rate limit tulis sensitif: in-memory per IP (per instance serverless;
 *   endpoint auth punya batas DB global tersendiri). 240 mutasi/menit/IP
 *   jauh di atas pemakaian normal, hanya menahan penyalahgunaan.
 */

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!MUTATING.has(req.method)) return NextResponse.next();
  if (pathname === "/api/cron" || pathname.startsWith("/api/cron/")) {
    return NextResponse.next();
  }

  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Permintaan lintas situs ditolak." },
      { status: 403 }
    );
  }

  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const source = origin ?? referer;
  if (source) {
    let sourceHost: string | null = null;
    try {
      sourceHost = new URL(source).host;
    } catch {
      sourceHost = null;
    }
    const host = req.headers.get("host") ?? req.nextUrl.host;
    if (!sourceHost || sourceHost !== host) {
      return NextResponse.json(
        { error: "Origin permintaan tidak cocok (CSRF)." },
        { status: 403 }
      );
    }
  }

  const ip = clientIpFromHeaders(req.headers);
  const decision = hitRateLimitMemory(`api-write:${ip}`, 240, 60 * 1000);
  if (!decision.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak permintaan. Coba lagi dalam ${decision.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(decision.retryAfterSec) } }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
