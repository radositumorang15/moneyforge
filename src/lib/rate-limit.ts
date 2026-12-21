/**
 * Rate limiting jendela geser (sliding window) murni + penyimpanan
 * in-memory. Serverless: tiap instance punya memori sendiri, jadi batas
 * in-memory bersifat per-instance (tetap menahan brute-force dari satu
 * sumber, tetapi bukan batas global yang ketat). Untuk endpoint auth,
 * server memakai tabel DB `rate_limit_hits` bila tersedia (global antar
 * instance) dan jatuh ke in-memory ini bila tabel belum dimigrasi —
 * lihat src/server/services/rate-limit.ts.
 */

export type RateLimitDecision = {
  allowed: boolean;
  /** Sisa kuota dalam jendela setelah permintaan ini. */
  remaining: number;
  /** Detik sampai kuota pulih (0 bila diizinkan). */
  retryAfterSec: number;
};

/** Keputusan murni dari daftar timestamp hit dalam jendela. */
export function decideRateLimit(
  hitsInWindow: number[],
  limit: number,
  windowMs: number,
  now: number
): RateLimitDecision {
  const inWindow = hitsInWindow.filter((t) => t > now - windowMs && t <= now);
  if (inWindow.length < limit) {
    return { allowed: true, remaining: limit - inWindow.length - 1, retryAfterSec: 0 };
  }
  const oldest = Math.min(...inWindow);
  const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  return { allowed: false, remaining: 0, retryAfterSec };
}

const store = new Map<string, number[]>();
const MAX_KEYS = 10000;

/** Catat satu hit in-memory dan putuskan boleh/tidak. */
export function hitRateLimitMemory(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): RateLimitDecision {
  const existing = (store.get(key) ?? []).filter((t) => t > now - windowMs);
  const decision = decideRateLimit(existing, limit, windowMs, now);
  if (decision.allowed) {
    existing.push(now);
    store.set(key, existing);
  } else if (existing.length > 0) {
    store.set(key, existing);
  } else {
    store.delete(key);
  }
  // Jaga memori: buang kunci tertua bila terlalu banyak.
  if (store.size > MAX_KEYS) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) store.delete(firstKey);
  }
  return decision;
}

export function resetRateLimitMemoryForTests(): void {
  store.clear();
}

/** IP klien dari header proxy (Netlify/Vercel mengisi x-forwarded-for). */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    headers.get("x-real-ip")?.trim() ||
    headers.get("cf-connecting-ip")?.trim() ||
    "unknown"
  );
}
