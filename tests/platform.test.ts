import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decideRateLimit,
  hitRateLimitMemory,
  resetRateLimitMemoryForTests,
  clientIpFromHeaders,
} from "../src/lib/rate-limit";
import { formatDateWithPref, normalizeDateFormat } from "../src/lib/format";
import { translate, normalizeLanguage } from "../src/lib/i18n";

test("rate limit jendela geser", () => {
  const now = 1_000_000;
  assert.equal(decideRateLimit([], 3, 60_000, now).allowed, true);
  assert.equal(decideRateLimit([now - 1000, now - 2000], 3, 60_000, now).remaining, 0);
  const blocked = decideRateLimit([now - 1000, now - 2000, now - 3000], 3, 60_000, now);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 60);
  // Hit lama di luar jendela tidak dihitung
  assert.equal(decideRateLimit([now - 120_000], 1, 60_000, now).allowed, true);
});

test("rate limit in-memory per kunci", () => {
  resetRateLimitMemoryForTests();
  const now = Date.now();
  assert.equal(hitRateLimitMemory("login:1.2.3.4:a@b.c", 2, 60_000, now).allowed, true);
  assert.equal(hitRateLimitMemory("login:1.2.3.4:a@b.c", 2, 60_000, now).allowed, true);
  assert.equal(hitRateLimitMemory("login:1.2.3.4:a@b.c", 2, 60_000, now).allowed, false);
  // Kunci lain tidak ikut terblokir
  assert.equal(hitRateLimitMemory("login:1.2.3.4:lain@b.c", 2, 60_000, now).allowed, true);
});

test("IP klien dari header proxy", () => {
  assert.equal(
    clientIpFromHeaders(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })),
    "1.2.3.4"
  );
  assert.equal(clientIpFromHeaders(new Headers()), "unknown");
});

test("format tanggal pilihan FR-S1", () => {
  const d = new Date(2026, 11, 21);
  assert.equal(formatDateWithPref(d, "dd MMM yyyy", "id"), "21 Des 2026");
  assert.equal(formatDateWithPref(d, "dd MMM yyyy", "en"), "21 Dec 2026");
  assert.equal(formatDateWithPref(d, "dd/mm/yyyy"), "21/12/2026");
  assert.equal(formatDateWithPref("bukan tanggal", "dd/mm/yyyy"), "-");
  assert.equal(normalizeDateFormat("dd/mm/yyyy"), "dd/mm/yyyy");
  assert.equal(normalizeDateFormat("lainnya"), "dd MMM yyyy");
});

test("kamus bahasa kerangka UI", () => {
  assert.equal(translate("id", "navTransactions"), "Transaksi");
  assert.equal(translate("en", "navTransactions"), "Transactions");
  assert.equal(translate("en", "settingsTitle"), "Settings");
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("fr"), "id");
});
