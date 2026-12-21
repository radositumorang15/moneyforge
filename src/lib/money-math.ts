/**
 * Logika uang murni (tanpa I/O/DB — dites di tests/):
 * header anggaran anti-dobel, rollover, ambang peringatan, posisi
 * investasi average-cost, konversi mata uang asing, validasi split,
 * dan predikat kepemilikan.
 */

export type BudgetLike = {
  categoryId: string | null;
  /** Batas efektif (termasuk rollover masuk). */
  limit: number;
  spent: number;
};

/**
 * Header anggaran tidak dobel hitung: bila ada anggaran total
 * (categoryId null), header memakai anggaran total itu saja; tanpa
 * anggaran total, header menjumlah anggaran per kategori.
 */
export function budgetHeaderTotals(budgets: BudgetLike[]): {
  totalBudget: number;
  totalSpent: number;
  hasTotalBudget: boolean;
} {
  const total = budgets.find((b) => b.categoryId === null);
  if (total) {
    return { totalBudget: total.limit, totalSpent: total.spent, hasTotalBudget: true };
  }
  return {
    totalBudget: budgets.reduce((s, b) => s + b.limit, 0),
    totalSpent: budgets.reduce((s, b) => s + b.spent, 0),
    hasTotalBudget: false,
  };
}

/** Sisa periode sebelumnya yang dibawa masuk; tidak pernah negatif. */
export function rolloverCarry(prevLimit: number, prevSpent: number): number {
  return Math.max(0, Math.round((prevLimit - prevSpent) * 100) / 100);
}

/** Ambang peringatan anggaran: 100 bila terlewati, 80 bila mendekati. */
export function budgetAlertThreshold(spent: number, limit: number): 80 | 100 | null {
  if (!(limit > 0)) return null;
  const pct = (spent / limit) * 100;
  if (pct >= 100) return 100;
  if (pct >= 80) return 80;
  return null;
}

export type InvestmentTxnLike = {
  kind: "buy" | "sell" | "dividend" | "split" | "fee";
  quantity: number;
  price: number;
  fee?: number;
  tax?: number;
  /** Kurs mata uang aset -> mata uang utama saat transaksi. */
  fxRate?: number;
};

export type PositionState = {
  units: number;
  /** Harga rata-rata per unit dalam mata uang utama (termasuk fee/pajak beli). */
  avgCost: number;
  realizedPL: number;
  dividends: number;
};

/**
 * Replay transaksi investasi satu posisi (average cost).
 * Jual melebihi kepemilikan dibatasi pada unit nyata (oversell data lama
 * tidak menciptakan untung fiktif; API menolak oversell baru).
 */
export function computePosition(txns: InvestmentTxnLike[]): PositionState {
  const cur: PositionState = { units: 0, avgCost: 0, realizedPL: 0, dividends: 0 };
  for (const t of txns) {
    const qty = Number(t.quantity) || 0;
    const price = Number(t.price) || 0;
    const fee = Number(t.fee ?? 0) || 0;
    const tax = Number(t.tax ?? 0) || 0;
    const fx = Number(t.fxRate ?? 1) || 1;
    if (t.kind === "buy") {
      const totalBuyCost = qty * price * fx + fee + tax;
      const newUnits = cur.units + qty;
      cur.avgCost = newUnits > 0 ? (cur.units * cur.avgCost + totalBuyCost) / newUnits : 0;
      cur.units = newUnits;
    } else if (t.kind === "sell") {
      const sellQty = Math.min(qty, Math.max(0, cur.units));
      if (sellQty > 0) {
        const proceeds = sellQty * price * fx - fee - tax;
        cur.realizedPL += proceeds - sellQty * cur.avgCost;
        cur.units = Math.max(0, cur.units - sellQty);
        if (cur.units === 0) cur.avgCost = 0;
      }
    } else if (t.kind === "dividend") {
      cur.dividends += qty * price * fx - fee - tax;
    } else if (t.kind === "split") {
      if (qty > 0 && cur.units > 0) {
        cur.units = cur.units * qty;
        cur.avgCost = cur.avgCost / qty;
      }
    } else if (t.kind === "fee") {
      cur.realizedPL -= fee + tax;
    }
  }
  return cur;
}

/** True bila jual `sellQty` melebihi kepemilikan saat ini. */
export function isOversell(ownedUnits: number, sellQty: number): boolean {
  return sellQty > ownedUnits + 1e-9;
}

/**
 * Konversi nominal mata uang asing ke mata uang utama.
 * fxRate = berapa mata uang utama per 1 unit mata uang asing
 * (mis. USD->IDR 16000). Dibulatkan 2 desimal.
 */
export function convertToBaseAmount(originalAmount: number, fxRate: number): number {
  return Math.round(originalAmount * fxRate * 100) / 100;
}

export const SUPPORTED_TXN_CURRENCIES = ["IDR", "USD", "SGD", "MYR", "EUR", "JPY", "AUD", "GBP"] as const;

export function normalizeCurrencyCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** Validasi murni split: jumlah harus sama nominal (toleransi 1 sen). */
export function validateSplitAmounts(
  totalAmount: number,
  splits: { categoryId: string; amount: number }[]
): { ok: true } | { ok: false; error: string } {
  if (splits.length < 2) return { ok: false, error: "Split membutuhkan minimal 2 kategori" };
  if (splits.length > 20) return { ok: false, error: "Split maksimal 20 kategori" };
  const seen = new Set<string>();
  let total = 0;
  for (const sp of splits) {
    if (!(sp.amount > 0)) return { ok: false, error: "Nominal tiap split harus lebih dari 0" };
    if (seen.has(sp.categoryId)) return { ok: false, error: "Kategori split tidak boleh dobel" };
    seen.add(sp.categoryId);
    total += sp.amount;
  }
  if (Math.abs(total - totalAmount) > 0.01) {
    return {
      ok: false,
      error: `Jumlah split (${total.toLocaleString("id-ID")}) harus sama dengan nominal transaksi (${totalAmount.toLocaleString("id-ID")})`,
    };
  }
  return { ok: true };
}

/**
 * Predikat kepemilikan murni: baris hanya boleh diakses pemiliknya.
 * Dipakai sebagai lapis aplikasi pengganti RLS (lihat README) dan dites.
 */
export function isOwnedBy(row: { userId: string } | null | undefined, userId: string): boolean {
  return Boolean(row && userId && row.userId === userId);
}

export type SplitLike = { categoryId: string; amount: number };

/**
 * Baris (kategori, nominal) untuk agregat per kategori: transaksi
 * bersplit menyumbang per split, transaksi biasa menyumbang kategori
 * induknya. Total income/expense tetap dari transaksi induk (anti-dobel).
 */
export function categoryContributionsPure(
  txn: { id?: string; categoryId: string | null; amount: number },
  splitsMap: Map<string, SplitLike[]>
): { categoryId: string; amount: number }[] {
  const splits = txn.id ? splitsMap.get(txn.id) : undefined;
  if (splits && splits.length > 0) {
    return splits.map((sp) => ({ categoryId: sp.categoryId, amount: sp.amount }));
  }
  return txn.categoryId ? [{ categoryId: txn.categoryId, amount: txn.amount }] : [];
}

/** Rollup subkategori ke induk (satu tingkat). */
export function rollupCategoryTotalsPure(
  totals: Map<string, number>,
  parentById: Map<string, string | null>
): Map<string, number> {
  const out = new Map(totals);
  for (const [catId, amt] of totals) {
    const parentId = parentById.get(catId);
    if (parentId && parentId !== catId) {
      out.set(parentId, (out.get(parentId) ?? 0) + amt);
    }
  }
  return out;
}
