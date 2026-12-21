/**
 * Helper periode keuangan terpusat (murni, tanpa I/O — mudah dites).
 *
 * Konvensi:
 * - Periode diwakili kunci "YYYY-MM-01" (bulan tempat periode DIMULAI),
 *   kompatibel dengan kolom budgets.period yang sudah ada.
 * - Periode dimulai tanggal `monthStartDay` (1–28 sesuai PRD) pukul 00.00
 *   zona waktu pengguna, dan berakhir tepat sebelum periode berikutnya.
 *   Contoh startDay=25: periode "2026-01-01" = 25 Jan 00.00 s.d. 25 Feb 00.00.
 * - Data lama monthStartDay 29–31 ditangani aman: dinormalisasi ke 28
 *   (bukan hari terakhir bulan) agar setiap bulan pasti punya tanggal mulai.
 * - Timezone tidak valid jatuh ke Asia/Jakarta.
 */

export const DEFAULT_TIMEZONE = "Asia/Jakarta";
export const MIN_MONTH_START_DAY = 1;
export const MAX_MONTH_START_DAY = 28;

export function normalizeMonthStartDay(value: unknown): number {
  const n = typeof value === "number" ? Math.trunc(value) : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_MONTH_START_DAY, Math.max(MIN_MONTH_START_DAY, n));
}

export function isValidTimezone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz: string | null | undefined): string {
  return isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
}

export type PeriodSettings = { monthStartDay: number; timezone: string };

export function normalizePeriodSettings(
  monthStartDay: unknown,
  timezone: string | null | undefined
): PeriodSettings {
  return {
    monthStartDay: normalizeMonthStartDay(monthStartDay),
    timezone: normalizeTimezone(timezone),
  };
}

type ZonedParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/** Komponen tanggal/jam suatu instant menurut zona waktu tertentu. */
export function zonedParts(date: Date, timezone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: normalizeTimezone(timezone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/**
 * Instant UTC untuk jam dinding (wall clock) tertentu di zona waktu.
 * Iterasi dua kali agar benar di sekitar transisi DST.
 */
export function zonedTimeToUtc(
  year: number,
  month: number, // 1-12
  day: number,
  timezone: string,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  const tz = normalizeTimezone(timezone);
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = target - asUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** "YYYY-MM-DD" tanggal lokal pengguna untuk suatu instant. */
export function zonedDateString(date: Date, timezone: string): string {
  const p = zonedParts(date, timezone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function periodKey(year: number, month: number): string {
  // month boleh di luar 1-12 (digeser), dinormalisasi.
  const d = new Date(Date.UTC(year, month - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function parsePeriodKey(period: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])-01$/.exec(period);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function shiftPeriodKey(period: string, delta: number): string {
  const parsed = parsePeriodKey(period);
  if (!parsed) return period;
  return periodKey(parsed.year, parsed.month + delta);
}

/** Kunci periode yang memuat instant `date`. */
export function periodForInstant(date: Date, settings: PeriodSettings): string {
  const { monthStartDay, timezone } = normalizePeriodSettings(
    settings.monthStartDay,
    settings.timezone
  );
  const p = zonedParts(date, timezone);
  return p.day >= monthStartDay
    ? periodKey(p.year, p.month)
    : periodKey(p.year, p.month - 1);
}

export type PeriodRange = {
  period: string;
  /** Awal periode (inklusif). */
  start: Date;
  /** Awal periode berikutnya (eksklusif). */
  end: Date;
};

/** Rentang instant [start, end) untuk kunci periode tertentu. */
export function periodRange(period: string, settings: PeriodSettings): PeriodRange {
  const { monthStartDay, timezone } = normalizePeriodSettings(
    settings.monthStartDay,
    settings.timezone
  );
  const parsed = parsePeriodKey(period) ?? { year: 1970, month: 1 };
  const start = zonedTimeToUtc(parsed.year, parsed.month, monthStartDay, timezone);
  const next = parsePeriodKey(periodKey(parsed.year, parsed.month + 1))!;
  const end = zonedTimeToUtc(next.year, next.month, monthStartDay, timezone);
  return { period: periodKey(parsed.year, parsed.month), start, end };
}

export function currentPeriodRange(now: Date, settings: PeriodSettings): PeriodRange {
  return periodRange(periodForInstant(now, settings), settings);
}

/**
 * Daftar `count` periode berurutan yang berakhir pada periode berisi `now`
 * (atau pada `endPeriod` bila diberikan), dari terlama ke terbaru.
 */
export function listPeriodRanges(
  count: number,
  settings: PeriodSettings,
  now: Date,
  endPeriod?: string
): PeriodRange[] {
  const last = endPeriod ?? periodForInstant(now, settings);
  const ranges: PeriodRange[] = [];
  for (let i = count - 1; i >= 0; i--) {
    ranges.push(periodRange(shiftPeriodKey(last, -i), settings));
  }
  return ranges;
}

/** Indeks periode (0 = terlama) yang memuat instant, atau -1 bila di luar. */
export function periodIndexForInstant(
  date: Date,
  ranges: PeriodRange[]
): number {
  const t = date.getTime();
  for (let i = 0; i < ranges.length; i++) {
    if (t >= ranges[i].start.getTime() && t < ranges[i].end.getTime()) return i;
  }
  return -1;
}
