export const CATEGORY_PALETTE = [
  "#E2541B",
  "#2F6FEB",
  "#1E9E5A",
  "#7A4DE8",
  "#F5A524",
  "#14A3B8",
  "#E0457B",
  "#737378",
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: "Makan & Minum", icon: "UtensilsCrossed", color: "#E2541B" },
  { name: "Belanja", icon: "ShoppingBag", color: "#2F6FEB" },
  { name: "Transportasi", icon: "Car", color: "#14A3B8" },
  { name: "Tagihan", icon: "Receipt", color: "#F5A524" },
  { name: "Kafe & Nongkrong", icon: "Coffee", color: "#7A4DE8" },
  { name: "Kesehatan", icon: "HeartPulse", color: "#1E9E5A" },
  { name: "Hiburan", icon: "Gamepad2", color: "#E0457B" },
  { name: "Pendidikan", icon: "GraduationCap", color: "#2F6FEB" },
  { name: "Olahraga", icon: "Dumbbell", color: "#1E9E5A" },
  { name: "Donasi", icon: "HandHeart", color: "#737378" },
];

export const DEFAULT_INCOME_CATEGORIES = [
  { name: "Gaji", icon: "Briefcase", color: "#1E9E5A" },
  { name: "Freelance", icon: "Laptop", color: "#2F6FEB" },
  { name: "Bonus", icon: "Gift", color: "#F5A524" },
  { name: "Hasil Investasi", icon: "TrendingUp", color: "#7A4DE8" },
  { name: "Lainnya", icon: "Sparkles", color: "#737378" },
];

export function formatNumberID(value: number): string {
  return Math.round(value).toLocaleString("id-ID");
}

export function formatCurrencyParts(value: number, currency = "IDR") {
  const isNeg = value < 0;
  const abs = Math.abs(value);
  if (currency === "IDR") {
    return {
      sign: isNeg ? "-" : "",
      prefix: "Rp ",
      main: Math.round(abs).toLocaleString("id-ID"),
      decimal: "",
    };
  }
  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  return {
    sign: isNeg ? "-" : "",
    prefix: currency === "USD" ? "$" : `${currency} `,
    main: Number(intPart).toLocaleString("en-US"),
    decimal: `.${decPart}`,
  };
}

export function formatMoneyText(value: number, currency = "IDR", hidden = false): string {
  if (hidden) return "••••••";
  const p = formatCurrencyParts(value, currency);
  return `${p.sign}${p.prefix}${p.main}${p.decimal}`;
}

export function formatCompactIDR(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  return `${sign}Rp ${Math.round(abs)}`;
}

const MONTHS_SHORT_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const MONTHS_LONG_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export type DateFormatPref = "dd MMM yyyy" | "dd/mm/yyyy";

export function normalizeDateFormat(value: unknown): DateFormatPref {
  return value === "dd/mm/yyyy" ? "dd/mm/yyyy" : "dd MMM yyyy";
}

const MONTHS_SHORT_EN = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Preferensi format tanggal/bahasa aktif di klien. Diatur AppProvider dari
 * pengaturan pengguna (DB) sehingga formatDateID di seluruh tampilan utama
 * mengikuti pilihan tanpa mengubah setiap pemanggil. Di server selalu
 * default "dd MMM yyyy" Bahasa Indonesia.
 */
let activeDatePref: { format: DateFormatPref; language: "id" | "en" } = {
  format: "dd MMM yyyy",
  language: "id",
};

export function setActiveDatePreference(pref: {
  format: DateFormatPref;
  language: "id" | "en";
}): void {
  activeDatePref = pref;
}

export function formatDateWithPref(
  input: string | Date,
  format: DateFormatPref,
  language: "id" | "en" = "id"
): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "-";
  if (format === "dd/mm/yyyy") {
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  const months = language === "en" ? MONTHS_SHORT_EN : MONTHS_SHORT_ID;
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateID(input: string | Date): string {
  return formatDateWithPref(input, activeDatePref.format, activeDatePref.language);
}

export function formatTimeID(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatRelativeDayID(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `Hari ini, ${formatTimeID(d)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return `Kemarin, ${formatTimeID(d)}`;
  }
  return `${d.getDate()} ${MONTHS_SHORT_ID[d.getMonth()]}, ${formatTimeID(d)}`;
}

export function formatMonthYearID(year: number, monthIndex0: number): string {
  return `${MONTHS_LONG_ID[monthIndex0]} ${year}`;
}

export function formatShortMonthID(monthIndex0: number): string {
  return MONTHS_SHORT_ID[monthIndex0] ?? "";
}

export function formatPercentID(value: number): string {
  return `${Math.abs(value).toFixed(2).replace(".", ",")}%`;
}

export function toMonthPeriod(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

/** "Senin, 21 Desember 2026" — nama hari & bulan Indonesia. */
const DAYS_LONG_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export function formatDateLongID(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "-";
  return `${DAYS_LONG_ID[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG_ID[d.getMonth()]} ${d.getFullYear()}`;
}

/** Label Indonesia dari periode "YYYY-MM-01" / "YYYY-MM", mis. "Desember 2026". */
export function formatMonthYearFromPeriodID(period: string): string {
  const [y, m] = period.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return period;
  return formatMonthYearID(y, m - 1);
}

/** Geser periode "YYYY-MM-01" sebanyak delta bulan, tetap format "YYYY-MM-01". */
export function shiftMonthPeriod(period: string, delta: number): string {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return toMonthPeriod(d);
}

/** "21 Des 2026, 14.30" untuk label di samping input datetime-local. */
export function formatDateTimeID(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "-";
  return `${formatDateID(d)}, ${formatTimeID(d).replace(":", ".")}`;
}
