import { test } from "node:test";
import assert from "node:assert/strict";
import {
  budgetHeaderTotals,
  rolloverCarry,
  budgetAlertThreshold,
  computePosition,
  isOversell,
  convertToBaseAmount,
  normalizeCurrencyCode,
  validateSplitAmounts,
  isOwnedBy,
  categoryContributionsPure,
  rollupCategoryTotalsPure,
} from "../src/lib/money-math";

test("header anggaran: ada anggaran total -> tidak dobel hitung kategori", () => {
  const header = budgetHeaderTotals([
    { categoryId: null, limit: 5_000_000, spent: 3_000_000 },
    { categoryId: "makan", limit: 1_500_000, spent: 1_200_000 },
    { categoryId: "transport", limit: 500_000, spent: 300_000 },
  ]);
  assert.equal(header.totalBudget, 5_000_000);
  assert.equal(header.totalSpent, 3_000_000);
  assert.equal(header.hasTotalBudget, true);
});

test("header anggaran: tanpa total -> jumlah per kategori", () => {
  const header = budgetHeaderTotals([
    { categoryId: "makan", limit: 1_500_000, spent: 1_200_000 },
    { categoryId: "transport", limit: 500_000, spent: 300_000 },
  ]);
  assert.equal(header.totalBudget, 2_000_000);
  assert.equal(header.totalSpent, 1_500_000);
  assert.equal(header.hasTotalBudget, false);
  assert.deepEqual(budgetHeaderTotals([]), {
    totalBudget: 0,
    totalSpent: 0,
    hasTotalBudget: false,
  });
});

test("rollover: sisa dibawa, kelebihan tidak jadi negatif", () => {
  assert.equal(rolloverCarry(1_000_000, 700_000), 300_000);
  assert.equal(rolloverCarry(1_000_000, 1_200_000), 0);
  assert.equal(rolloverCarry(100.1, 0), 100.1);
});

test("ambang peringatan anggaran 80/100", () => {
  assert.equal(budgetAlertThreshold(799, 1000), null);
  assert.equal(budgetAlertThreshold(800, 1000), 80);
  assert.equal(budgetAlertThreshold(999, 1000), 80);
  assert.equal(budgetAlertThreshold(1000, 1000), 100);
  assert.equal(budgetAlertThreshold(1500, 1000), 100);
  assert.equal(budgetAlertThreshold(100, 0), null);
});

test("investasi average cost termasuk fee, jual sebagian realized", () => {
  const pos = computePosition([
    { kind: "buy", quantity: 100, price: 1000, fee: 1000 }, // modal 101.000, avg 1010
    { kind: "buy", quantity: 100, price: 1200, fee: 0 }, // avg (101000+120000)/200=1105
    { kind: "sell", quantity: 50, price: 1500, fee: 500 }, // hasil 74.500 - 55.250 = 19.250
  ]);
  assert.equal(pos.units, 150);
  assert.equal(pos.avgCost, 1105);
  assert.equal(pos.realizedPL, 19250);
});

test("investasi oversell dibatasi kepemilikan (tidak untung fiktif)", () => {
  const pos = computePosition([
    { kind: "buy", quantity: 10, price: 1000 },
    { kind: "sell", quantity: 50, price: 2000 }, // hanya 10 yang nyata
  ]);
  assert.equal(pos.units, 0);
  assert.equal(pos.avgCost, 0);
  assert.equal(pos.realizedPL, 10_000);
  const empty = computePosition([{ kind: "sell", quantity: 5, price: 2000 }]);
  assert.equal(empty.realizedPL, 0);
  assert.equal(isOversell(10, 11), true);
  assert.equal(isOversell(10, 10), false);
});

test("investasi kurs asing, dividen, split, fee mandiri", () => {
  const pos = computePosition([
    // Beli 2 unit @ USD 100, kurs 16.000 -> modal Rp3.200.000, avg 1.600.000
    { kind: "buy", quantity: 2, price: 100, fxRate: 16000 },
    // Dividen USD 5/unit kurs 16.500 -> Rp165.000
    { kind: "dividend", quantity: 2, price: 5, fxRate: 16500 },
    // Split 1:4 -> 8 unit, avg 400.000
    { kind: "split", quantity: 4, price: 0 },
    // Jual 4 @ USD 30 kurs 16.000 -> hasil 1.920.000 - modal 1.600.000
    { kind: "sell", quantity: 4, price: 30, fxRate: 16000 },
    { kind: "fee", quantity: 0, price: 0, fee: 10_000 },
  ]);
  assert.equal(pos.units, 4);
  assert.equal(pos.avgCost, 400_000);
  assert.equal(pos.dividends, 165_000);
  assert.equal(pos.realizedPL, 320_000 - 10_000);
});

test("konversi mata uang asing ke mata uang utama", () => {
  assert.equal(convertToBaseAmount(25, 16000), 400_000);
  assert.equal(convertToBaseAmount(10.5, 15555.5), 163_332.75);
  assert.equal(normalizeCurrencyCode("usd"), "USD");
  assert.equal(normalizeCurrencyCode("US"), null);
  assert.equal(normalizeCurrencyCode(123), null);
});

test("validasi split: jumlah, dobel, minimal", () => {
  assert.equal(
    validateSplitAmounts(100_000, [
      { categoryId: "a", amount: 60_000 },
      { categoryId: "b", amount: 40_000 },
    ]).ok,
    true
  );
  assert.equal(
    validateSplitAmounts(100_000, [
      { categoryId: "a", amount: 60_000 },
      { categoryId: "b", amount: 30_000 },
    ]).ok,
    false
  );
  assert.equal(
    validateSplitAmounts(100_000, [
      { categoryId: "a", amount: 50_000 },
      { categoryId: "a", amount: 50_000 },
    ]).ok,
    false
  );
  assert.equal(validateSplitAmounts(100_000, [{ categoryId: "a", amount: 100_000 }]).ok, false);
});

test("agregat kategori split anti-dobel + rollup subkategori", () => {
  const splits = new Map([
    [
      "txn1",
      [
        { categoryId: "makan", amount: 60_000 },
        { categoryId: "kopi", amount: 40_000 },
      ],
    ],
  ]);
  const contrib = categoryContributionsPure(
    { id: "txn1", categoryId: "makan", amount: 100_000 },
    splits
  );
  assert.equal(contrib.reduce((s, c) => s + c.amount, 0), 100_000);
  assert.deepEqual(
    categoryContributionsPure({ id: "txn2", categoryId: "makan", amount: 50_000 }, splits),
    [{ categoryId: "makan", amount: 50_000 }]
  );
  const rolled = rollupCategoryTotalsPure(
    new Map([
      ["kopi", 40_000],
      ["makan", 60_000],
    ]),
    new Map([
      ["kopi", "makan"],
      ["makan", null],
    ])
  );
  assert.equal(rolled.get("makan"), 100_000);
  assert.equal(rolled.get("kopi"), 40_000);
});

test("kepemilikan: hanya pemilik yang boleh akses", () => {
  assert.equal(isOwnedBy({ userId: "u1" }, "u1"), true);
  assert.equal(isOwnedBy({ userId: "u1" }, "u2"), false);
  assert.equal(isOwnedBy(null, "u1"), false);
  assert.equal(isOwnedBy({ userId: "u1" }, ""), false);
});
