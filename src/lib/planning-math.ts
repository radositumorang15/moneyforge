/**
 * Matematika perencanaan murni (tanpa I/O — mudah dites):
 * jadwal tagihan berulang, proyeksi target tabungan, jadwal cicilan utang,
 * dan normalisasi tag.
 */

export const BILL_FREQUENCIES = [
  "once",
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "semiannual",
  "yearly",
] as const;
export type BillFrequency = (typeof BILL_FREQUENCIES)[number];

export const BILL_FREQUENCY_LABELS: Record<string, string> = {
  once: "Sekali",
  weekly: "Mingguan",
  biweekly: "2 Mingguan",
  monthly: "Bulanan",
  quarterly: "3 Bulanan",
  semiannual: "6 Bulanan",
  yearly: "Tahunan",
};

export function isBillFrequency(v: string): v is BillFrequency {
  return (BILL_FREQUENCIES as readonly string[]).includes(v);
}

function parseDateOnly(s: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return { y, m: mo, d };
}

function fmtDateOnly(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Tambah bulan ke tanggal "YYYY-MM-DD", hari dibatasi akhir bulan tujuan. */
export function addMonthsToDateOnly(dateStr: string, months: number): string | null {
  const p = parseDateOnly(dateStr);
  if (!p) return null;
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const d = Math.min(p.d, daysInMonth(y, m));
  return fmtDateOnly(y, m, d);
}

export function addDaysToDateOnly(dateStr: string, days: number): string | null {
  const p = parseDateOnly(dateStr);
  if (!p) return null;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return fmtDateOnly(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Tanggal jatuh tempo periode berikutnya, atau null untuk tagihan sekali.
 * Catatan: tagihan bulanan tgl 31 -> Feb 28 -> Mar 28 (hari mengikuti
 * hasil pembatasan bulan sebelumnya).
 */
export function nextBillDueDate(dueDate: string, frequency: string): string | null {
  switch (frequency) {
    case "once":
      return null;
    case "weekly":
      return addDaysToDateOnly(dueDate, 7);
    case "biweekly":
      return addDaysToDateOnly(dueDate, 14);
    case "monthly":
      return addMonthsToDateOnly(dueDate, 1);
    case "quarterly":
      return addMonthsToDateOnly(dueDate, 3);
    case "semiannual":
      return addMonthsToDateOnly(dueDate, 6);
    case "yearly":
      return addMonthsToDateOnly(dueDate, 12);
    default:
      return null;
  }
}

/** Selisih hari kalender b - a untuk tanggal "YYYY-MM-DD". */
export function diffDaysDateOnly(a: string, b: string): number | null {
  const pa = parseDateOnly(a);
  const pb = parseDateOnly(b);
  if (!pa || !pb) return null;
  return Math.round(
    (Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000
  );
}

export type GoalProjection = {
  /** Rata-rata kontribusi per bulan (30,44 hari) sejak kontribusi pertama. */
  avgMonthlyContribution: number;
  /** Estimasi tanggal tercapai "YYYY-MM-DD", null bila belum bisa dihitung. */
  estimatedDate: string | null;
  /** Perkiraan bulan tersisa (pecahan), null bila belum bisa dihitung. */
  monthsRemaining: number | null;
  reached: boolean;
};

/**
 * Proyeksi FR-G2: rata-rata kontribusi bulanan dihitung dari total
 * kontribusi dibagi lama sejak kontribusi pertama (minimal 1 bulan agar
 * kontribusi pertama yang besar tidak membuat proyeksi terlalu optimistis).
 */
export function projectGoalCompletion(input: {
  targetAmount: number;
  currentAmount: number;
  contributions: { amount: number; contributedAt: Date }[];
  now: Date;
}): GoalProjection {
  const { targetAmount, currentAmount, contributions, now } = input;
  if (currentAmount >= targetAmount) {
    return { avgMonthlyContribution: 0, estimatedDate: null, monthsRemaining: 0, reached: true };
  }
  const valid = contributions.filter((c) => c.amount > 0);
  if (valid.length === 0) {
    return { avgMonthlyContribution: 0, estimatedDate: null, monthsRemaining: null, reached: false };
  }
  const total = valid.reduce((s, c) => s + c.amount, 0);
  const first = Math.min(...valid.map((c) => c.contributedAt.getTime()));
  const elapsedMonths = Math.max(1, (now.getTime() - first) / (30.4375 * 86400000));
  const avgMonthly = total / elapsedMonths;
  if (!(avgMonthly > 0)) {
    return { avgMonthlyContribution: 0, estimatedDate: null, monthsRemaining: null, reached: false };
  }
  const remaining = targetAmount - currentAmount;
  const monthsRemaining = remaining / avgMonthly;
  const eta = new Date(now.getTime() + monthsRemaining * 30.4375 * 86400000);
  return {
    avgMonthlyContribution: avgMonthly,
    estimatedDate: eta.toISOString().slice(0, 10),
    monthsRemaining,
    reached: false,
  };
}

export type InstallmentInterval = "weekly" | "biweekly" | "monthly";
export const INSTALLMENT_INTERVALS: InstallmentInterval[] = [
  "weekly",
  "biweekly",
  "monthly",
];
export const INSTALLMENT_INTERVAL_LABELS: Record<string, string> = {
  weekly: "per minggu",
  biweekly: "per 2 minggu",
  monthly: "per bulan",
};

const PERIODS_PER_YEAR: Record<InstallmentInterval, number> = {
  weekly: 52,
  biweekly: 26,
  monthly: 12,
};

export type InstallmentScheduleRow = {
  index: number; // 1-based
  dueDate: string | null;
  payment: number;
  principalPart: number;
  interestPart: number;
  remainingPrincipal: number;
  /** true bila total pembayaran tercatat sudah menutup angsuran ini. */
  covered: boolean;
};

/**
 * Jadwal cicilan anuitas (FR-D2). Bunga tahunan persen (0 = tanpa bunga).
 * Angsuran per periode dihitung dari pokok/tenor/bunga bila tidak
 * diberikan eksplisit. Baris terakhir disesuaikan agar sisa pokok tepat 0.
 */
export function buildInstallmentSchedule(input: {
  principal: number;
  tenor: number;
  interval: InstallmentInterval;
  annualInterestRatePct?: number;
  installmentAmount?: number | null;
  firstDueDate?: string | null;
  paidAmount?: number;
}): { installmentAmount: number; totalPayment: number; rows: InstallmentScheduleRow[] } {
  const tenor = Math.max(1, Math.min(600, Math.trunc(input.tenor)));
  const principal = Math.max(0, input.principal);
  const ratePerPeriod =
    Math.max(0, input.annualInterestRatePct ?? 0) / 100 / PERIODS_PER_YEAR[input.interval];

  let installment: number;
  if (input.installmentAmount && input.installmentAmount > 0) {
    installment = input.installmentAmount;
  } else if (ratePerPeriod > 0) {
    installment =
      (principal * ratePerPeriod) / (1 - Math.pow(1 + ratePerPeriod, -tenor));
  } else {
    installment = principal / tenor;
  }
  installment = Math.round(installment * 100) / 100;

  const rows: InstallmentScheduleRow[] = [];
  let balance = principal;
  let cumulative = 0;
  const paid = Math.max(0, input.paidAmount ?? 0);
  for (let i = 1; i <= tenor; i++) {
    const interestPart = Math.round(balance * ratePerPeriod * 100) / 100;
    let principalPart = installment - interestPart;
    let payment = installment;
    if (i === tenor || principalPart >= balance) {
      principalPart = balance;
      payment = Math.round((principalPart + interestPart) * 100) / 100;
    }
    principalPart = Math.round(principalPart * 100) / 100;
    balance = Math.max(0, Math.round((balance - principalPart) * 100) / 100);
    cumulative += payment;
    const dueDate = input.firstDueDate
      ? input.interval === "monthly"
        ? addMonthsToDateOnly(input.firstDueDate, i - 1)
        : addDaysToDateOnly(input.firstDueDate, (i - 1) * (input.interval === "weekly" ? 7 : 14))
      : null;
    rows.push({
      index: i,
      dueDate,
      payment,
      principalPart,
      interestPart,
      remainingPrincipal: balance,
      covered: paid >= cumulative - 0.005,
    });
    if (balance <= 0 && i < tenor) {
      // Pokok habis lebih awal (angsuran eksplisit terlalu besar):
      // sisa baris nol agar tenor tetap utuh.
      for (let j = i + 1; j <= tenor; j++) {
        rows.push({
          index: j,
          dueDate: input.firstDueDate
            ? input.interval === "monthly"
              ? addMonthsToDateOnly(input.firstDueDate, j - 1)
              : addDaysToDateOnly(input.firstDueDate, (j - 1) * (input.interval === "weekly" ? 7 : 14))
            : null,
          payment: 0,
          principalPart: 0,
          interestPart: 0,
          remainingPrincipal: 0,
          covered: true,
        });
      }
      break;
    }
  }
  return {
    installmentAmount: installment,
    totalPayment: Math.round(rows.reduce((s, r) => s + r.payment, 0) * 100) / 100,
    rows,
  };
}

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/**
 * Normalisasi tag: trim, spasi berlebih dirapikan, kosong dibuang,
 * duplikat (tidak peka huruf besar/kecil) dibuang mempertahankan yang
 * pertama. Mengembalikan null bila melanggar batas jumlah/panjang.
 */
export function normalizeTags(tags: string[]): string[] | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/g, " ");
    if (!tag) continue;
    if (tag.length > MAX_TAG_LENGTH) return null;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  if (out.length > MAX_TAGS) return null;
  return out;
}
