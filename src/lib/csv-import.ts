/**
 * Logika impor CSV transaksi bersama klien (pratinjau) & server
 * (validasi ulang). Pemetaan kolom fleksibel: pengguna memilih kolom
 * mana untuk tiap field; tebakan awal dari nama header Indonesia/Inggris.
 */

export const IMPORT_FIELDS = [
  { key: "date", label: "Tanggal", required: true },
  { key: "amount", label: "Nominal", required: true },
  { key: "type", label: "Tipe (pemasukan/pengeluaran)", required: false },
  { key: "category", label: "Kategori", required: false },
  { key: "wallet", label: "Dompet", required: false },
  { key: "merchant", label: "Merchant / Judul", required: false },
  { key: "note", label: "Catatan", required: false },
  { key: "tags", label: "Tag (pisah koma)", required: false },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
/** Indeks kolom CSV per field, -1 = tidak dipetakan. */
export type ImportMapping = Record<ImportFieldKey, number>;

export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const HEADER_HINTS: Record<ImportFieldKey, string[]> = {
  date: ["tanggal", "date", "waktu", "time", "tgl"],
  amount: ["nominal", "amount", "jumlah", "nilai", "total", "harga"],
  type: ["tipe", "type", "jenis", "arus"],
  category: ["kategori", "category"],
  wallet: ["dompet", "wallet", "akun", "account", "rekening", "sumber"],
  merchant: ["merchant", "judul", "toko", "nama", "keterangan", "deskripsi", "description", "title"],
  note: ["catatan", "note", "memo"],
  tags: ["tag", "label"],
};

export function guessMapping(headers: string[]): ImportMapping {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const used = new Set<number>();
  const mapping = {} as ImportMapping;
  for (const field of IMPORT_FIELDS) {
    let idx = -1;
    for (const hint of HEADER_HINTS[field.key]) {
      idx = lower.findIndex((h, i) => !used.has(i) && h.includes(hint));
      if (idx >= 0) break;
    }
    mapping[field.key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return mapping;
}

/**
 * Parse nominal format Indonesia/Inggris: "Rp 1.500.000", "1.500.000,50",
 * "1500000", "-25.000", "(25.000)" (negatif), "1,500,000.50".
 * Mengembalikan null bila tidak terbaca.
 */
export function parseAmountID(raw: string): number | null {
  let s = raw.trim().replace(/^(rp|idr|usd|\$)\s*/i, "").replace(/\s+/g, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // Pemisah desimal = yang paling kanan.
    if (lastComma > lastDot) normalized = s.replace(/\./g, "").replace(",", ".");
    else normalized = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    // "1,500,000" ribuan Inggris vs "1500,50" desimal Indonesia.
    normalized =
      parts.length > 2 || (parts[1]?.length === 3 && parts[0].length <= 3 && parts.length === 2 && Number(parts[0]) > 0 && parts[1] === "000")
        ? s.replace(/,/g, "")
        : s.replace(",", ".");
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length > 1) {
      // "1500,500" ambigu; perlakukan sebagai desimal (Indonesia).
      normalized = s.replace(",", ".");
    }
  } else if (lastDot >= 0) {
    const parts = s.split(".");
    // "1.500.000" / "25.000" ribuan Indonesia; "1500.50" desimal.
    normalized =
      parts.length > 2 || parts[parts.length - 1].length === 3
        ? s.replace(/\./g, "")
        : s;
  } else {
    normalized = s;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

/**
 * Parse tanggal: ISO (2026-12-21, dengan jam opsional), DD/MM/YYYY,
 * DD-MM-YYYY, DD.MM.YYYY. Mengembalikan ISO string (tengah hari lokal
 * agar tidak bergeser hari karena zona waktu) atau null.
 */
export function parseDateID(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const [, y, m, d, hh, mm, ss] = iso;
    const dt = new Date(
      Number(y), Number(m) - 1, Number(d),
      hh ? Number(hh) : 12, mm ? Number(mm) : 0, ss ? Number(ss) : 0
    );
    if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return null;
    return dt.toISOString();
  }
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?:[ ](\d{1,2}):(\d{2}))?/);
  if (dmy) {
    const [, d, m, y, hh, mm] = dmy;
    const dt = new Date(
      Number(y), Number(m) - 1, Number(d),
      hh ? Number(hh) : 12, mm ? Number(mm) : 0
    );
    if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return null;
    return dt.toISOString();
  }
  return null;
}

export function parseTypeID(raw: string): "income" | "expense" | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (["income", "pemasukan", "masuk", "kredit", "credit", "cr", "+", "in"].includes(s)) return "income";
  if (["expense", "pengeluaran", "keluar", "debit", "debet", "db", "-", "out"].includes(s)) return "expense";
  if (s.includes("masuk") || s.includes("income")) return "income";
  if (s.includes("keluar") || s.includes("expense") || s.includes("pengeluaran")) return "expense";
  return null;
}

export type NormalizedImportRow = {
  /** Nomor baris data (1 = baris pertama setelah header). */
  rowNumber: number;
  dateISO: string;
  amount: number;
  type: "income" | "expense";
  categoryName: string | null;
  walletName: string | null;
  merchant: string | null;
  note: string | null;
  tags: string[];
};

export type ImportRowResult =
  | { ok: true; row: NormalizedImportRow }
  | { ok: false; rowNumber: number; error: string };

/**
 * Normalisasi satu baris CSV sesuai pemetaan. Tipe ditentukan dari kolom
 * tipe bila ada; bila tidak, nominal negatif = pengeluaran, positif =
 * pemasukan. Nominal disimpan selalu positif.
 */
export function normalizeImportRow(
  cells: string[],
  mapping: ImportMapping,
  rowNumber: number
): ImportRowResult {
  const get = (key: ImportFieldKey): string => {
    const idx = mapping[key];
    return idx >= 0 ? (cells[idx] ?? "").trim() : "";
  };
  const dateISO = parseDateID(get("date"));
  if (!dateISO) {
    return { ok: false, rowNumber, error: `Tanggal "${get("date")}" tidak terbaca (pakai YYYY-MM-DD atau DD/MM/YYYY)` };
  }
  const rawAmount = parseAmountID(get("amount"));
  if (rawAmount === null || rawAmount === 0) {
    return { ok: false, rowNumber, error: `Nominal "${get("amount")}" tidak terbaca atau nol` };
  }
  const typeFromColumn = mapping.type >= 0 ? parseTypeID(get("type")) : null;
  if (mapping.type >= 0 && get("type") && !typeFromColumn) {
    return { ok: false, rowNumber, error: `Tipe "${get("type")}" tidak dikenal (pemasukan/pengeluaran)` };
  }
  const type = typeFromColumn ?? (rawAmount < 0 ? "expense" : "income");
  const note = get("note").slice(0, 1000) || null;
  const merchant = get("merchant").slice(0, 120) || null;
  const tags = get("tags")
    ? get("tags").split(/[,;|]/).map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, 10)
    : [];
  return {
    ok: true,
    row: {
      rowNumber,
      dateISO,
      amount: Math.abs(rawAmount),
      type,
      categoryName: get("category").slice(0, 60) || null,
      walletName: get("wallet").slice(0, 60) || null,
      merchant,
      note,
      tags,
    },
  };
}

/** Kunci dedupe: tanggal (hari) + nominal + dompet + merchant + tipe. */
export function importDedupeKey(input: {
  dateISO: string;
  amount: number;
  walletName: string | null;
  merchant: string | null;
  type: string;
}): string {
  return [
    input.dateISO.slice(0, 10),
    input.amount.toFixed(2),
    (input.walletName ?? "").trim().toLowerCase(),
    (input.merchant ?? "").trim().toLowerCase(),
    input.type,
  ].join("|");
}
