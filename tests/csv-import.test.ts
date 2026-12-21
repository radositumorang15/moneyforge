import { test } from "node:test";
import assert from "node:assert/strict";
import {
  guessMapping,
  parseAmountID,
  parseDateID,
  parseTypeID,
  normalizeImportRow,
  importDedupeKey,
} from "../src/lib/csv-import";
import { parseCsv, buildCsv, sanitizeCsvCell } from "../src/lib/csv";

test("parser nominal Indonesia/Inggris", () => {
  assert.equal(parseAmountID("Rp 1.500.000"), 1_500_000);
  assert.equal(parseAmountID("1.500.000,50"), 1_500_000.5);
  assert.equal(parseAmountID("1500000"), 1_500_000);
  assert.equal(parseAmountID("-25.000"), -25_000);
  assert.equal(parseAmountID("(25.000)"), -25_000);
  assert.equal(parseAmountID("1,500,000.50"), 1_500_000.5);
  assert.equal(parseAmountID("bukan angka"), null);
  assert.equal(parseAmountID(""), null);
});

test("parser tanggal impor", () => {
  assert.ok(parseDateID("2026-12-21")?.startsWith("2026-12-21"));
  assert.ok(parseDateID("21/12/2026"));
  assert.ok(parseDateID("21-12-2026"));
  assert.equal(parseDateID("32/13/2026"), null);
  assert.equal(parseDateID("kemarin"), null);
});

test("parser tipe & tebakan pemetaan header", () => {
  assert.equal(parseTypeID("Pemasukan"), "income");
  assert.equal(parseTypeID("pengeluaran"), "expense");
  assert.equal(parseTypeID("transfer"), null);
  const mapping = guessMapping(["Tanggal", "Nominal", "Kategori", "Dompet", "Keterangan"]);
  assert.equal(mapping.date, 0);
  assert.equal(mapping.amount, 1);
  assert.equal(mapping.category, 2);
  assert.equal(mapping.wallet, 3);
});

test("normalisasi baris impor: negatif = pengeluaran", () => {
  const mapping = guessMapping(["Tanggal", "Nominal", "Kategori"]);
  const ok = normalizeImportRow(["21/12/2026", "-50.000", "Makan & Minum"], mapping, 1);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.row.amount, 50_000);
    assert.equal(ok.row.type, "expense");
    assert.equal(ok.row.categoryName, "Makan & Minum");
  }
  const bad = normalizeImportRow(["bukan", "50.000", "Makan"], mapping, 2);
  assert.equal(bad.ok, false);
  const zero = normalizeImportRow(["21/12/2026", "0", "Makan"], mapping, 3);
  assert.equal(zero.ok, false);
});

test("kunci dedupe impor stabil", () => {
  const a = importDedupeKey({
    dateISO: "2026-12-21T05:00:00.000Z",
    amount: 50_000,
    walletName: "BCA",
    merchant: "Kopi",
    type: "expense",
  });
  const b = importDedupeKey({
    dateISO: "2026-12-21T10:00:00.000Z",
    amount: 50_000,
    walletName: "bca",
    merchant: "kopi",
    type: "expense",
  });
  assert.equal(a, b);
});

test("parser CSV kutip/delimiter + ekspor anti formula injection", () => {
  const parsed = parseCsv('Tanggal;Nominal;Keterangan\n21/12/2026;50000;"Kopi; susu"\n');
  assert.deepEqual(parsed.headers, ["Tanggal", "Nominal", "Keterangan"]);
  assert.equal(parsed.rows[0][2], "Kopi; susu");
  assert.equal(sanitizeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvCell("Kopi"), "Kopi");
  const csv = buildCsv([["a", 'b"c']]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"b""c"'));
});
