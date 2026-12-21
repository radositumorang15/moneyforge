/**
 * Matematika jadwal murni (tanpa I/O — mudah dites) untuk Batch C:
 * transaksi berulang, pengingat DCA, kunci dedupe ringkasan, harga usang.
 * Semua tanggal berbentuk "YYYY-MM-DD" (tanggal kalender lokal pengguna).
 */
import { addDaysToDateOnly, addMonthsToDateOnly, diffDaysDateOnly } from "./planning-math";

export const RECURRING_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
};

export function isRecurringFrequency(v: string): v is RecurringFrequency {
  return (RECURRING_FREQUENCIES as readonly string[]).includes(v);
}

/** Tanggal jalan berikutnya setelah `dateStr` (interval >= 1). */
export function nextRecurringDate(
  dateStr: string,
  frequency: RecurringFrequency,
  intervalCount = 1
): string | null {
  const n = Math.max(1, Math.min(366, Math.trunc(intervalCount) || 1));
  switch (frequency) {
    case "daily":
      return addDaysToDateOnly(dateStr, n);
    case "weekly":
      return addDaysToDateOnly(dateStr, 7 * n);
    case "monthly":
      return addMonthsToDateOnly(dateStr, n);
  }
}

/**
 * Daftar tanggal jatuh tempo yang harus dibuat sekarang: mulai dari
 * `nextRunDate` selama <= `today` (dan <= `endDate` bila ada), dibatasi
 * `maxCatchUp` agar cron yang lama mati tidak membanjiri transaksi.
 * Mengembalikan tanggal-tanggalnya dan next_run baru sesudahnya.
 * Bila catch-up terpotong batas, sisa tanggal lama DILEWATI (next_run
 * dilompatkan melewati hari ini) — dicatat lewat `skipped`.
 */
export function recurringDueDates(input: {
  nextRunDate: string;
  frequency: RecurringFrequency;
  intervalCount?: number;
  today: string;
  endDate?: string | null;
  maxCatchUp?: number;
}): { dueDates: string[]; nextRunDate: string; skipped: number; finished: boolean } {
  const maxCatchUp = Math.max(1, input.maxCatchUp ?? 31);
  const dueDates: string[] = [];
  let cursor: string | null = input.nextRunDate;
  let skipped = 0;
  let guard = 0;
  while (cursor && guard < 5000) {
    guard++;
    if (input.endDate && cursor > input.endDate) {
      return { dueDates, nextRunDate: cursor, skipped, finished: true };
    }
    if (cursor > input.today) break;
    if (dueDates.length < maxCatchUp) {
      dueDates.push(cursor);
    } else {
      skipped++;
    }
    cursor = nextRecurringDate(cursor, input.frequency, input.intervalCount ?? 1);
  }
  const finished = Boolean(input.endDate && cursor && cursor > input.endDate);
  return {
    dueDates,
    nextRunDate: cursor ?? input.nextRunDate,
    skipped,
    finished,
  };
}

/** Kunci minggu ISO "YYYY-Www" untuk dedupe ringkasan mingguan. */
export function isoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  // Geser ke Kamis minggu yang sama (aturan ISO 8601).
  const dayNum = (dt.getUTCDay() + 6) % 7; // Senin=0
  dt.setUTCDate(dt.getUTCDate() - dayNum + 3);
  const isoYear = dt.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const fDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fDayNum + 3);
  const week = 1 + Math.round((dt.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/** Senin minggu yang memuat tanggal ini ("YYYY-MM-DD"). */
export function mondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = (dt.getUTCDay() + 6) % 7;
  return addDaysToDateOnly(dateStr, -dayNum) ?? dateStr;
}

/** Ambang harga usang (FR-N1): lebih tua dari sekian hari. */
export const STALE_PRICE_DAYS = 7;

export function isPriceStale(
  lastPriceAt: Date | string | null | undefined,
  now: Date,
  thresholdDays = STALE_PRICE_DAYS
): boolean {
  if (!lastPriceAt) return true;
  const t = lastPriceAt instanceof Date ? lastPriceAt.getTime() : Date.parse(lastPriceAt);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t > thresholdDays * 86400000;
}

/** Selisih hari kalender dari `from` ke `to` (positif bila `to` lebih baru). */
export function daysBetween(from: string, to: string): number {
  return diffDaysDateOnly(from, to) ?? 0;
}
