import { test } from "node:test";
import assert from "node:assert/strict";
import {
  nextBillDueDate,
  addMonthsToDateOnly,
  projectGoalCompletion,
  buildInstallmentSchedule,
  normalizeTags,
} from "../src/lib/planning-math";
import {
  nextRecurringDate,
  recurringDueDates,
  isPriceStale,
  isoWeekKey,
} from "../src/lib/schedule-math";

test("jadwal tagihan periode berikut", () => {
  assert.equal(nextBillDueDate("2026-01-15", "monthly"), "2026-02-15");
  assert.equal(nextBillDueDate("2026-01-31", "monthly"), "2026-02-28");
  assert.equal(nextBillDueDate("2026-01-15", "weekly"), "2026-01-22");
  assert.equal(nextBillDueDate("2026-01-15", "quarterly"), "2026-04-15");
  assert.equal(nextBillDueDate("2026-01-15", "yearly"), "2027-01-15");
  assert.equal(nextBillDueDate("2026-01-15", "once"), null);
  assert.equal(addMonthsToDateOnly("2026-12-15", 2), "2027-02-15");
  assert.equal(addMonthsToDateOnly("bukan-tanggal", 1), null);
});

test("proyeksi target tabungan", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const reached = projectGoalCompletion({
    targetAmount: 1_000_000,
    currentAmount: 1_000_000,
    contributions: [],
    now,
  });
  assert.equal(reached.reached, true);

  const none = projectGoalCompletion({
    targetAmount: 1_000_000,
    currentAmount: 0,
    contributions: [],
    now,
  });
  assert.equal(none.estimatedDate, null);

  // Kontribusi 300rb/bulan selama 2 bulan, sisa 600rb -> ~2 bulan lagi
  const proj = projectGoalCompletion({
    targetAmount: 1_200_000,
    currentAmount: 600_000,
    contributions: [
      { amount: 300_000, contributedAt: new Date("2026-04-01T00:00:00Z") },
      { amount: 300_000, contributedAt: new Date("2026-05-01T00:00:00Z") },
    ],
    now,
  });
  assert.ok(proj.avgMonthlyContribution > 250_000);
  assert.ok(proj.monthsRemaining != null && proj.monthsRemaining > 1.5 && proj.monthsRemaining < 2.5);
  assert.ok(proj.estimatedDate != null && proj.estimatedDate > "2026-07-01");
});

test("cicilan tanpa bunga: angsuran rata, sisa pokok habis", () => {
  const schedule = buildInstallmentSchedule({
    principal: 1_200_000,
    tenor: 12,
    interval: "monthly",
    firstDueDate: "2026-02-01",
  });
  assert.equal(schedule.installmentAmount, 100_000);
  assert.equal(schedule.rows.length, 12);
  assert.equal(schedule.rows[11].remainingPrincipal, 0);
  assert.equal(schedule.rows[0].dueDate, "2026-02-01");
  assert.equal(schedule.rows[11].dueDate, "2027-01-01");
  assert.equal(schedule.totalPayment, 1_200_000);
});

test("cicilan berbunga anuitas: total > pokok, tertutup oleh pembayaran", () => {
  const schedule = buildInstallmentSchedule({
    principal: 10_000_000,
    tenor: 10,
    interval: "monthly",
    annualInterestRatePct: 12,
    paidAmount: 2_200_000,
  });
  assert.ok(schedule.totalPayment > 10_000_000);
  assert.equal(schedule.rows[9].remainingPrincipal, 0);
  assert.equal(schedule.rows[0].covered, true);
  assert.equal(schedule.rows[9].covered, false);
  // Bunga baris pertama = 1% pokok
  assert.equal(schedule.rows[0].interestPart, 100_000);
});

test("transaksi berulang: tanggal berikut + catch-up terbatas", () => {
  assert.equal(nextRecurringDate("2026-01-31", "monthly"), "2026-02-28");
  assert.equal(nextRecurringDate("2026-01-01", "weekly", 2), "2026-01-15");
  assert.equal(nextRecurringDate("2026-01-01", "daily", 3), "2026-01-04");

  const due = recurringDueDates({
    nextRunDate: "2026-01-01",
    frequency: "daily",
    today: "2026-01-05",
  });
  assert.deepEqual(due.dueDates, [
    "2026-01-01",
    "2026-01-02",
    "2026-01-03",
    "2026-01-04",
    "2026-01-05",
  ]);
  assert.equal(due.nextRunDate, "2026-01-06");

  const capped = recurringDueDates({
    nextRunDate: "2026-01-01",
    frequency: "daily",
    today: "2026-03-01",
    maxCatchUp: 5,
  });
  assert.equal(capped.dueDates.length, 5);
  assert.ok(capped.skipped > 0);
  assert.ok(capped.nextRunDate > "2026-03-01");

  const ended = recurringDueDates({
    nextRunDate: "2026-01-01",
    frequency: "monthly",
    today: "2026-06-01",
    endDate: "2026-02-15",
  });
  assert.deepEqual(ended.dueDates, ["2026-01-01", "2026-02-01"]);
  assert.equal(ended.finished, true);
});

test("harga usang & kunci minggu ISO", () => {
  const now = new Date("2026-06-10T00:00:00Z");
  assert.equal(isPriceStale(null, now), true);
  assert.equal(isPriceStale(new Date("2026-06-09T00:00:00Z"), now), false);
  assert.equal(isPriceStale(new Date("2026-06-01T00:00:00Z"), now), true);
  assert.equal(isoWeekKey("2026-01-01"), "2026-W01");
});

test("normalisasi tag", () => {
  assert.deepEqual(normalizeTags([" Kopi ", "kopi", "", "kerja"]), ["Kopi", "kerja"]);
  assert.equal(normalizeTags(["x".repeat(31)]), null);
  assert.equal(
    normalizeTags(Array.from({ length: 11 }, (_, i) => `tag${i}`)),
    null
  );
});
