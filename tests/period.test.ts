import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMonthStartDay,
  normalizeTimezone,
  periodForInstant,
  periodRange,
  listPeriodRanges,
  periodIndexForInstant,
  shiftPeriodKey,
  zonedDateString,
} from "../src/lib/period";

test("monthStartDay dinormalisasi 1-28", () => {
  assert.equal(normalizeMonthStartDay(0), 1);
  assert.equal(normalizeMonthStartDay(1), 1);
  assert.equal(normalizeMonthStartDay(25), 25);
  assert.equal(normalizeMonthStartDay(31), 28);
  assert.equal(normalizeMonthStartDay("bukan angka"), 1);
});

test("timezone tidak valid jatuh ke Asia/Jakarta", () => {
  assert.equal(normalizeTimezone("Asia/Jakarta"), "Asia/Jakarta");
  assert.equal(normalizeTimezone("Mars/Olympus"), "Asia/Jakarta");
  assert.equal(normalizeTimezone(null), "Asia/Jakarta");
});

test("periode monthStartDay=25: sebelum tgl 25 masuk periode bulan lalu", () => {
  const settings = { monthStartDay: 25, timezone: "Asia/Jakarta" };
  // 24 Jan 2026 12.00 WIB = 05.00 UTC
  assert.equal(periodForInstant(new Date("2026-01-24T05:00:00Z"), settings), "2025-12-01");
  // 25 Jan 2026 00.30 WIB = 24 Jan 17.30 UTC
  assert.equal(periodForInstant(new Date("2026-01-24T17:30:00Z"), settings), "2026-01-01");
});

test("periode monthStartDay=1 mengikuti bulan kalender zona pengguna", () => {
  const settings = { monthStartDay: 1, timezone: "Asia/Jakarta" };
  // 31 Des 2025 17.30 UTC = 1 Jan 2026 00.30 WIB
  assert.equal(periodForInstant(new Date("2025-12-31T17:30:00Z"), settings), "2026-01-01");
  // Zona lain: instant sama masih Desember di New York
  assert.equal(
    periodForInstant(new Date("2025-12-31T17:30:00Z"), {
      monthStartDay: 1,
      timezone: "America/New_York",
    }),
    "2025-12-01"
  );
});

test("rentang periode [start,end) tepat di tengah malam zona pengguna", () => {
  const range = periodRange("2026-01-01", { monthStartDay: 25, timezone: "Asia/Jakarta" });
  assert.equal(range.start.toISOString(), "2026-01-24T17:00:00.000Z"); // 25 Jan 00.00 WIB
  assert.equal(range.end.toISOString(), "2026-02-24T17:00:00.000Z"); // 25 Feb 00.00 WIB
});

test("daftar periode berurutan dan indeks instant", () => {
  const settings = { monthStartDay: 1, timezone: "Asia/Jakarta" };
  const ranges = listPeriodRanges(3, settings, new Date("2026-03-15T05:00:00Z"));
  assert.deepEqual(
    ranges.map((r) => r.period),
    ["2026-01-01", "2026-02-01", "2026-03-01"]
  );
  assert.equal(periodIndexForInstant(new Date("2026-02-10T05:00:00Z"), ranges), 1);
  assert.equal(periodIndexForInstant(new Date("2025-12-10T05:00:00Z"), ranges), -1);
  assert.equal(shiftPeriodKey("2026-01-01", -1), "2025-12-01");
  assert.equal(shiftPeriodKey("2026-12-01", 1), "2027-01-01");
});

test("tanggal lokal zona pengguna", () => {
  assert.equal(zonedDateString(new Date("2026-01-01T17:30:00Z"), "Asia/Jakarta"), "2026-01-02");
  assert.equal(zonedDateString(new Date("2026-01-01T17:30:00Z"), "UTC"), "2026-01-01");
});
