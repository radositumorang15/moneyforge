import { sqlClient } from "@/db";
import {
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
  normalizeNotificationPrefs,
  type NotificationPrefs,
} from "@/lib/auth";
import { formatMoneyText } from "@/lib/format";
import {
  normalizePeriodSettings,
  periodForInstant,
  periodRange,
  shiftPeriodKey,
  zonedDateString,
  zonedTimeToUtc,
  type PeriodSettings,
} from "@/lib/period";
import {
  nextBillDueDate,
  diffDaysDateOnly,
  addDaysToDateOnly,
} from "@/lib/planning-math";
import {
  recurringDueDates,
  nextRecurringDate,
  isoWeekKey,
  mondayOfWeek,
  isPriceStale,
  isRecurringFrequency,
  type RecurringFrequency,
} from "@/lib/schedule-math";
import { NOT_ADJUSTMENT_SQL } from "./ownership";
import { getSplitsMap, categoryContributions } from "./finance";
import { createNotification } from "./notifications";
import { sendEmail, emailConfigured } from "./email";
import { priceProvider, isAutoPriceSource } from "./prices";

/**
 * Job terjadwal Batch C. Semua langkah idempoten:
 * - notifikasi didedupe lewat notifications.dedupe_key,
 * - transaksi berulang didedupe lewat recurring_executions (rule+tanggal),
 * - tagihan/anggaran periode berikut memakai NOT EXISTS / konflik unik,
 * - harga & kurs memakai upsert per tanggal.
 * Aman dijalankan berulang (mis. cron harian + pemanggilan manual).
 * Membutuhkan migrasi Batch C; pra-migrasi melempar MigrationRequiredError.
 */

export class MigrationRequiredError extends Error {
  constructor() {
    super("MIGRATION_REQUIRED");
    this.name = "MigrationRequiredError";
  }
}

export type CronSummary = {
  users: number;
  recurringCreated: number;
  recurringSkipped: number;
  billsNextCreated: number;
  billReminders: number;
  budgetAlerts: number;
  budgetsCopied: number;
  dcaReminders: number;
  summaries: number;
  stalePriceAlerts: number;
  pricesUpdated: number;
  priceErrors: string[];
  fxUpdated: number;
  emailsSent: number;
  emailsSkipped: number;
  emailsFailed: number;
  errors: string[];
};

type CronUser = {
  id: string;
  email: string;
  name: string;
  currency: string;
  settings: PeriodSettings;
  prefs: NotificationPrefs;
};

function dateOnly(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

async function loadUsers(): Promise<CronUser[]> {
  const rows = (await sqlClient.query(
    `SELECT id, email, name, currency, timezone, month_start_day,
            to_jsonb(users)->'notification_prefs' AS notification_prefs
     FROM duitku.users ORDER BY created_at ASC`
  )) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    email: String(r.email),
    name: String(r.name),
    currency: String(r.currency ?? "IDR").trim() || "IDR",
    settings: normalizePeriodSettings(
      r.month_start_day as number,
      r.timezone as string
    ),
    prefs: normalizeNotificationPrefs(r.notification_prefs),
  }));
}

/** Pengeluaran per kategori (rollup subkategori ke induk) + total periode. */
async function spentForPeriod(
  userId: string,
  period: string,
  settings: PeriodSettings
): Promise<{ byCategory: Map<string, number>; total: number }> {
  const range = periodRange(period, settings);
  const [rows, cats] = await Promise.all([
    sqlClient.query(
      `SELECT t.id, t.category_id AS "categoryId", t.amount
       FROM duitku.transactions t
       WHERE t.user_id = $1::uuid AND t.type = 'expense'
         AND t.deleted_at IS NULL
         AND t.occurred_at >= $2::timestamptz AND t.occurred_at < $3::timestamptz
         ${NOT_ADJUSTMENT_SQL}`,
      [userId, range.start.toISOString(), range.end.toISOString()]
    ) as unknown as Promise<{ id: string; categoryId: string | null; amount: string }[]>,
    sqlClient.query(
      `SELECT id, parent_id AS "parentId" FROM duitku.categories WHERE user_id = $1::uuid`,
      [userId]
    ) as unknown as Promise<{ id: string; parentId: string | null }[]>,
  ]);
  const parentById = new Map(cats.map((c) => [c.id, c.parentId]));
  const byCategory = new Map<string, number>();
  let total = 0;
  const splitsMap = await getSplitsMap(userId, rows.map((r) => r.id));
  for (const r of rows) {
    const amt = Number(r.amount);
    total += amt;
    // Per kategori per split (FR-T6); total dari nominal induk.
    for (const c of categoryContributions(
      { id: r.id, categoryId: r.categoryId, amount: amt },
      splitsMap
    )) {
      byCategory.set(c.categoryId, (byCategory.get(c.categoryId) ?? 0) + c.amount);
      const parent = parentById.get(c.categoryId);
      if (parent && parent !== c.categoryId) {
        byCategory.set(parent, (byCategory.get(parent) ?? 0) + c.amount);
      }
    }
  }
  return { byCategory, total };
}

async function emailUser(
  summary: CronSummary,
  user: CronUser,
  subject: string,
  text: string
): Promise<void> {
  const res = await sendEmail({ to: user.email, subject, text });
  if (res.sent) summary.emailsSent++;
  else if (res.skipped) summary.emailsSkipped++;
  else {
    summary.emailsFailed++;
    summary.errors.push(`email: ${res.error ?? "gagal"}`);
  }
}

// ---------------------------------------------------------------- recurring
async function runRecurring(
  user: CronUser,
  today: string,
  summary: CronSummary
): Promise<void> {
  const rules = (await sqlClient.query(
    `SELECT id, name, type, frequency, interval_count AS "intervalCount",
            next_run_date AS "nextRunDate", end_date AS "endDate"
     FROM duitku.recurring_rules
     WHERE user_id = $1::uuid AND active AND next_run_date <= $2::date
     ORDER BY next_run_date ASC`,
    [user.id, today]
  )) as unknown as Record<string, unknown>[];

  for (const rule of rules) {
    const frequency = String(rule.frequency);
    if (!isRecurringFrequency(frequency)) continue;
    const { dueDates, nextRunDate, skipped, finished } = recurringDueDates({
      nextRunDate: dateOnly(rule.nextRunDate),
      frequency: frequency as RecurringFrequency,
      intervalCount: Number(rule.intervalCount ?? 1),
      today,
      endDate: rule.endDate ? dateOnly(rule.endDate) : null,
      maxCatchUp: 31,
    });
    summary.recurringSkipped += skipped;
    let lastCreated: string | null = null;
    for (const runDate of dueDates) {
      const [y, m, d] = runDate.split("-").map(Number);
      const occurredAt = zonedTimeToUtc(y, m, d, user.settings.timezone, 12);
      const rows = (await sqlClient.query(
        `WITH valid AS (
           SELECT r.* FROM duitku.recurring_rules r
           WHERE r.id = $1::uuid AND r.user_id = $2::uuid AND r.active
             AND EXISTS (SELECT 1 FROM duitku.wallets w
                         WHERE w.id = r.wallet_id AND w.user_id = r.user_id)
             AND (r.type <> 'transfer' OR EXISTS (
                    SELECT 1 FROM duitku.wallets w
                    WHERE w.id = r.to_wallet_id AND w.user_id = r.user_id))
             AND (r.category_id IS NULL OR EXISTS (
                    SELECT 1 FROM duitku.categories c
                    WHERE c.id = r.category_id AND c.user_id = r.user_id
                      AND c.type = r.type))
         ),
         exec AS (
           INSERT INTO duitku.recurring_executions (rule_id, run_date, user_id)
           SELECT id, $3::date, user_id FROM valid
           ON CONFLICT (rule_id, run_date) DO NOTHING
           RETURNING rule_id
         ),
         txn AS (
           INSERT INTO duitku.transactions
             (user_id, type, wallet_id, to_wallet_id, category_id, amount,
              occurred_at, merchant, note, tags, recurring_rule_id)
           SELECT v.user_id, v.type, v.wallet_id, v.to_wallet_id, v.category_id,
                  v.amount, $4::timestamptz, v.merchant, v.note, v.tags, v.id
           FROM valid v JOIN exec e ON e.rule_id = v.id
           RETURNING id
         ),
         link AS (
           UPDATE duitku.recurring_executions
           SET transaction_id = (SELECT id FROM txn)
           WHERE rule_id = $1::uuid AND run_date = $3::date
             AND EXISTS (SELECT 1 FROM txn)
           RETURNING rule_id
         )
         SELECT (SELECT id FROM txn) AS transaction_id`,
        [String(rule.id), user.id, runDate, occurredAt.toISOString()]
      )) as unknown as Record<string, unknown>[];
      if (rows[0]?.transaction_id) {
        summary.recurringCreated++;
        lastCreated = runDate;
      }
    }
    await sqlClient.query(
      `UPDATE duitku.recurring_rules
       SET next_run_date = $3::date,
           last_run_date = COALESCE($4::date, last_run_date),
           active = CASE WHEN $5::boolean THEN false ELSE active END,
           updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [String(rule.id), user.id, nextRunDate, lastCreated, finished]
    );
  }
}

// --------------------------------------------------------------------- bills
async function runBills(
  user: CronUser,
  today: string,
  summary: CronSummary
): Promise<void> {
  // Tagihan periode berikut yang terlewat dibuat: tagihan berulang yang
  // sudah lunas tetapi periode berikutnya belum ada (mis. lunas sebelum
  // fitur periode-berikut ada, atau tagihan berikutnya terhapus).
  const paid = (await sqlClient.query(
    `SELECT id, name, amount, due_date AS "dueDate", frequency,
            COALESCE((to_jsonb(bills)->>'reminder_days')::int, 1) AS "reminderDays",
            category_id AS "categoryId", wallet_id AS "walletId"
     FROM duitku.bills
     WHERE user_id = $1::uuid AND paid_at IS NOT NULL AND frequency <> 'once'
     ORDER BY due_date DESC`,
    [user.id]
  )) as unknown as Record<string, unknown>[];
  const seenSeries = new Set<string>();
  for (const bill of paid) {
    const seriesKey = `${bill.name}|${bill.frequency}`;
    if (seenSeries.has(seriesKey)) continue; // cukup tagihan lunas terbaru
    seenSeries.add(seriesKey);
    const nextDue = nextBillDueDate(dateOnly(bill.dueDate), String(bill.frequency));
    if (!nextDue || nextDue > today) continue;
    const rows = (await sqlClient.query(
      `INSERT INTO duitku.bills
         (user_id, name, amount, due_date, frequency, reminder_days, wallet_id, category_id)
       SELECT $1::uuid, $2, $3::numeric, $4::date, $5, $6::smallint, $7::uuid, $8::uuid
       WHERE NOT EXISTS (
         SELECT 1 FROM duitku.bills b2
         WHERE b2.user_id = $1::uuid AND b2.name = $2 AND b2.frequency = $5
           AND b2.paid_at IS NULL AND b2.due_date >= $4::date
       )
       RETURNING id`,
      [
        user.id,
        String(bill.name),
        String(bill.amount),
        nextDue,
        String(bill.frequency),
        Number(bill.reminderDays ?? 1),
        bill.walletId ?? null,
        bill.categoryId ?? null,
      ]
    )) as unknown as Record<string, unknown>[];
    if (rows.length > 0) summary.billsNextCreated++;
  }

  if (!user.prefs.billReminders) return;
  const unpaid = (await sqlClient.query(
    `SELECT id, name, amount, due_date AS "dueDate",
            COALESCE((to_jsonb(bills)->>'reminder_days')::int, 1) AS "reminderDays"
     FROM duitku.bills
     WHERE user_id = $1::uuid AND paid_at IS NULL
     ORDER BY due_date ASC`,
    [user.id]
  )) as unknown as Record<string, unknown>[];
  for (const bill of unpaid) {
    const dueDate = dateOnly(bill.dueDate);
    const daysLeft = diffDaysDateOnly(today, dueDate) ?? 0;
    const reminderDays = Number(bill.reminderDays ?? 1);
    if (daysLeft > reminderDays) continue;
    const amountText = formatMoneyText(Number(bill.amount), user.currency);
    let kind: string;
    let dedupeKey: string;
    let title: string;
    let body: string;
    if (daysLeft > 0) {
      kind = "bill_reminder";
      dedupeKey = `bill:${bill.id}:remind:${dueDate}`;
      title = `Tagihan ${bill.name} jatuh tempo dalam ${daysLeft} hari`;
      body = `${bill.name} sebesar ${amountText} jatuh tempo pada ${dueDate}.`;
    } else if (daysLeft === 0) {
      kind = "bill_due";
      dedupeKey = `bill:${bill.id}:due:${dueDate}`;
      title = `Tagihan ${bill.name} jatuh tempo hari ini`;
      body = `${bill.name} sebesar ${amountText} jatuh tempo hari ini (${dueDate}).`;
    } else {
      kind = "bill_overdue";
      // Terlambat diingatkan maksimal sekali seminggu.
      dedupeKey = `bill:${bill.id}:overdue:${dueDate}:${isoWeekKey(today)}`;
      title = `Tagihan ${bill.name} terlambat ${-daysLeft} hari`;
      body = `${bill.name} sebesar ${amountText} seharusnya dibayar pada ${dueDate}.`;
    }
    const created = await createNotification(user.id, {
      kind,
      title,
      body,
      dedupeKey,
      link: "/bills",
      push: true,
    });
    if (created) {
      summary.billReminders++;
      if (kind !== "bill_reminder") {
        await emailUser(summary, user, title, `${body}\n\nBuka MoneyForge untuk menandai tagihan ini lunas.`);
      }
    }
  }
}

// ------------------------------------------------------------------- budgets
async function runBudgets(
  user: CronUser,
  now: Date,
  summary: CronSummary
): Promise<void> {
  const period = periodForInstant(now, user.settings);
  const prevPeriod = shiftPeriodKey(period, -1);

  // Salin otomatis anggaran periode lalu yang rollover=true dan belum
  // punya anggaran periode ini (sisa periode lalu dibawa masuk).
  const [prevBudgets, curBudgets] = await Promise.all([
    sqlClient.query(
      `SELECT id, category_id AS "categoryId", amount,
              COALESCE((to_jsonb(budgets)->>'rollover_amount')::numeric, 0) AS "rolloverAmount",
              rollover
       FROM duitku.budgets WHERE user_id = $1::uuid AND period = $2::date`,
      [user.id, prevPeriod]
    ) as unknown as Promise<Record<string, unknown>[]>,
    sqlClient.query(
      `SELECT id, category_id AS "categoryId", amount,
              COALESCE((to_jsonb(budgets)->>'rollover_amount')::numeric, 0) AS "rolloverAmount"
       FROM duitku.budgets WHERE user_id = $1::uuid AND period = $2::date`,
      [user.id, period]
    ) as unknown as Promise<Record<string, unknown>[]>,
  ]);
  const curCategoryIds = new Set(curBudgets.map((b) => String(b.categoryId ?? "total")));
  const rolloverPrev = prevBudgets.filter(
    (b) => b.rollover === true && !curCategoryIds.has(String(b.categoryId ?? "total"))
  );
  if (rolloverPrev.length > 0) {
    const prevSpent = await spentForPeriod(user.id, prevPeriod, user.settings);
    for (const prev of rolloverPrev) {
      const prevLimit = Number(prev.amount) + Number(prev.rolloverAmount ?? 0);
      const spent = prev.categoryId
        ? prevSpent.byCategory.get(String(prev.categoryId)) ?? 0
        : prevSpent.total;
      const carry = Math.max(0, Math.round((prevLimit - spent) * 100) / 100);
      const rows = (await sqlClient.query(
        `INSERT INTO duitku.budgets (user_id, category_id, period, amount, rollover, rollover_amount)
         SELECT $1::uuid, $2::uuid, $3::date, $4::numeric, true, $5::numeric
         WHERE NOT EXISTS (
           SELECT 1 FROM duitku.budgets b2
           WHERE b2.user_id = $1::uuid AND b2.period = $3::date
             AND b2.category_id IS NOT DISTINCT FROM $2::uuid
         )
         RETURNING id, category_id AS "categoryId", amount,
                   rollover_amount AS "rolloverAmount"`,
        [user.id, prev.categoryId ?? null, period, String(prev.amount), carry.toFixed(2)]
      )) as unknown as Record<string, unknown>[];
      if (rows.length > 0) {
        summary.budgetsCopied++;
        curBudgets.push(rows[0]);
      }
    }
  }

  if (!user.prefs.budgetAlerts || curBudgets.length === 0) return;
  const spent = await spentForPeriod(user.id, period, user.settings);
  const catNames = new Map<string, string>();
  const catRows = (await sqlClient.query(
    `SELECT id, name FROM duitku.categories WHERE user_id = $1::uuid`,
    [user.id]
  )) as unknown as { id: string; name: string }[];
  for (const c of catRows) catNames.set(c.id, c.name);

  for (const b of curBudgets) {
    const limit = Number(b.amount) + Number(b.rolloverAmount ?? 0);
    if (limit <= 0) continue;
    const used = b.categoryId
      ? spent.byCategory.get(String(b.categoryId)) ?? 0
      : spent.total;
    const pct = (used / limit) * 100;
    const threshold = pct >= 100 ? 100 : pct >= 80 ? 80 : null;
    if (!threshold) continue;
    const name = b.categoryId
      ? catNames.get(String(b.categoryId)) ?? "Kategori"
      : "Total Bulanan";
    const created = await createNotification(user.id, {
      kind: threshold >= 100 ? "budget_over" : "budget_warn",
      title:
        threshold >= 100
          ? `Anggaran ${name} terlewati!`
          : `Anggaran ${name} mencapai ${Math.round(pct)}%`,
      body: `Pengeluaran ${name} periode ini ${formatMoneyText(used, user.currency)} dari batas ${formatMoneyText(limit, user.currency)} (${Math.round(pct)}%).`,
      dedupeKey: `budget:${b.id}:${period}:${threshold}`,
      link: "/budgets",
      push: true,
    });
    if (created) summary.budgetAlerts++;
  }
}

// ----------------------------------------------------------------------- DCA
async function runDca(
  user: CronUser,
  today: string,
  summary: CronSummary
): Promise<void> {
  const rows = (await sqlClient.query(
    `SELECT d.id, d.name, d.amount, d.frequency,
            d.interval_count AS "intervalCount",
            d.next_run_date AS "nextRunDate", d.reminder_days AS "reminderDays",
            d.end_date AS "endDate", a.symbol AS "assetSymbol"
     FROM duitku.dca_reminders d
     LEFT JOIN duitku.assets a ON a.id = d.asset_id AND a.user_id = d.user_id
     WHERE d.user_id = $1::uuid AND d.active
     ORDER BY d.next_run_date ASC`,
    [user.id]
  )) as unknown as Record<string, unknown>[];

  for (const dca of rows) {
    const nextRun = dateOnly(dca.nextRunDate);
    const daysLeft = diffDaysDateOnly(today, nextRun) ?? 0;
    const reminderDays = Number(dca.reminderDays ?? 1);
    const label = dca.assetSymbol ? `${dca.name} (${dca.assetSymbol})` : String(dca.name);
    const amountText = formatMoneyText(Number(dca.amount), user.currency);

    if (daysLeft > 0 && daysLeft <= reminderDays && user.prefs.dcaReminders) {
      const created = await createNotification(user.id, {
        kind: "dca_reminder",
        title: `Setoran rutin ${label} dalam ${daysLeft} hari`,
        body: `Siapkan ${amountText} untuk setoran rutin ${label} pada ${nextRun}.`,
        dedupeKey: `dca:${dca.id}:remind:${nextRun}`,
        link: "/investments",
        push: true,
      });
      if (created) summary.dcaReminders++;
    }

    if (daysLeft <= 0) {
      if (user.prefs.dcaReminders) {
        const created = await createNotification(user.id, {
          kind: "dca_due",
          title: `Waktunya setoran rutin ${label}`,
          body: `Setoran rutin ${label} sebesar ${amountText} dijadwalkan pada ${nextRun}. Catat pembelianmu di halaman Investasi.`,
          dedupeKey: `dca:${dca.id}:due:${nextRun}`,
          link: "/investments",
          push: true,
        });
        if (created) summary.dcaReminders++;
      }
      // Majukan jadwal ke tanggal berikutnya yang masih di masa depan.
      const frequency = String(dca.frequency);
      if (isRecurringFrequency(frequency)) {
        const { nextRunDate, finished } = recurringDueDates({
          nextRunDate: nextRun,
          frequency: frequency as RecurringFrequency,
          intervalCount: Number(dca.intervalCount ?? 1),
          today,
          endDate: dca.endDate ? dateOnly(dca.endDate) : null,
          maxCatchUp: 1,
        });
        await sqlClient.query(
          `UPDATE duitku.dca_reminders
           SET next_run_date = $3::date,
               active = CASE WHEN $4::boolean THEN false ELSE active END,
               updated_at = now()
           WHERE id = $1::uuid AND user_id = $2::uuid`,
          [String(dca.id), user.id, nextRunDate, finished]
        );
      }
    }
  }
}

// ----------------------------------------------------------------- summaries
async function cashflowBetween(
  userId: string,
  start: Date,
  end: Date
): Promise<{ income: number; expense: number; topCategory: string | null; topAmount: number }> {
  const rows = (await sqlClient.query(
    `SELECT t.type, COALESCE(SUM(t.amount),0) AS total
     FROM duitku.transactions t
     WHERE t.user_id = $1::uuid AND t.deleted_at IS NULL
       AND t.occurred_at >= $2::timestamptz AND t.occurred_at < $3::timestamptz
       ${NOT_ADJUSTMENT_SQL}
     GROUP BY t.type`,
    [userId, start.toISOString(), end.toISOString()]
  )) as unknown as { type: string; total: string }[];
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.type === "income") income = Number(r.total);
    if (r.type === "expense") expense = Number(r.total);
  }
  const top = (await sqlClient.query(
    `SELECT c.name, COALESCE(SUM(t.amount),0) AS total
     FROM duitku.transactions t
     JOIN duitku.categories c ON c.id = t.category_id AND c.user_id = t.user_id
     WHERE t.user_id = $1::uuid AND t.type = 'expense' AND t.deleted_at IS NULL
       AND t.occurred_at >= $2::timestamptz AND t.occurred_at < $3::timestamptz
       ${NOT_ADJUSTMENT_SQL}
     GROUP BY c.name ORDER BY total DESC LIMIT 1`,
    [userId, start.toISOString(), end.toISOString()]
  )) as unknown as { name: string; total: string }[];
  return {
    income,
    expense,
    topCategory: top[0]?.name ?? null,
    topAmount: top[0] ? Number(top[0].total) : 0,
  };
}

async function runSummaries(
  user: CronUser,
  now: Date,
  today: string,
  summary: CronSummary
): Promise<void> {
  const tz = user.settings.timezone;
  const money = (v: number) => formatMoneyText(v, user.currency);

  if (user.prefs.weeklySummary) {
    // Ringkasan minggu lalu (Senin-Minggu), dikirim Senin-Rabu agar
    // cron yang terlewat sehari tetap terkirim, dedupe per minggu ISO.
    const monday = mondayOfWeek(today);
    const dayIndex = diffDaysDateOnly(monday, today) ?? 0;
    if (dayIndex <= 2) {
      const prevMonday = addDaysToDateOnly(monday, -7)!;
      const [py, pm, pd] = prevMonday.split("-").map(Number);
      const [my, mm, md] = monday.split("-").map(Number);
      const cf = await cashflowBetween(
        user.id,
        zonedTimeToUtc(py, pm, pd, tz),
        zonedTimeToUtc(my, mm, md, tz)
      );
      const body =
        `Minggu lalu (${prevMonday} s.d. ${addDaysToDateOnly(monday, -1)}): ` +
        `pemasukan ${money(cf.income)}, pengeluaran ${money(cf.expense)}, ` +
        `selisih ${money(cf.income - cf.expense)}.` +
        (cf.topCategory
          ? ` Pengeluaran terbesar: ${cf.topCategory} ${money(cf.topAmount)}.`
          : "");
      const created = await createNotification(user.id, {
        kind: "weekly_summary",
        title: "Ringkasan mingguan keuanganmu",
        body,
        dedupeKey: `summary:weekly:${isoWeekKey(prevMonday)}`,
        link: "/reports",
        push: true,
      });
      if (created) {
        summary.summaries++;
        await emailUser(
          summary,
          user,
          "Ringkasan mingguan MoneyForge",
          `Halo ${user.name},\n\n${body}\n\nBuka MoneyForge untuk detail laporan.`
        );
      }
    }
  }

  if (user.prefs.monthlySummary) {
    const period = periodForInstant(now, user.settings);
    const range = periodRange(period, user.settings);
    const daysIntoPeriod = Math.floor(
      (now.getTime() - range.start.getTime()) / 86400000
    );
    if (daysIntoPeriod <= 6) {
      const prevPeriod = shiftPeriodKey(period, -1);
      const prevRange = periodRange(prevPeriod, user.settings);
      const cf = await cashflowBetween(user.id, prevRange.start, prevRange.end);
      const body =
        `Periode lalu: pemasukan ${money(cf.income)}, pengeluaran ${money(cf.expense)}, ` +
        `selisih ${money(cf.income - cf.expense)}.` +
        (cf.topCategory
          ? ` Pengeluaran terbesar: ${cf.topCategory} ${money(cf.topAmount)}.`
          : "");
      const created = await createNotification(user.id, {
        kind: "monthly_summary",
        title: "Ringkasan bulanan keuanganmu",
        body,
        dedupeKey: `summary:monthly:${prevPeriod}`,
        link: "/reports",
        push: true,
      });
      if (created) {
        summary.summaries++;
        await emailUser(
          summary,
          user,
          "Ringkasan bulanan MoneyForge",
          `Halo ${user.name},\n\n${body}\n\nBuka MoneyForge untuk detail laporan.`
        );
      }
    }
  }
}

// -------------------------------------------------------------------- prices
type AutoAsset = {
  id: string;
  userId: string;
  type: string;
  symbol: string;
  currency: string;
  priceSource: string;
  baseCurrency: string;
  timezone: string;
};

/**
 * Perbarui harga aset priceSource otomatis + kurs USD/IDR harian.
 * Kegagalan per aset dicatat di summary.priceErrors, job tetap lanjut.
 * `onlyUserId` membatasi ke satu pengguna (tombol manual di UI).
 */
export async function refreshAutoPrices(
  now: Date,
  summary: CronSummary,
  onlyUserId?: string
): Promise<void> {
  // Kurs USD/IDR harian selalu disimpan (FR-I12) walau belum ada aset.
  try {
    const rate = await priceProvider.fetchFxRate("USD", "IDR");
    const rateDate = zonedDateString(now, "Asia/Jakarta");
    await sqlClient.query(
      `INSERT INTO duitku.fx_rates (base_currency, quote_currency, rate_date, rate, source)
       VALUES ('USD', 'IDR', $1::date, $2::numeric, $3)
       ON CONFLICT (base_currency, quote_currency, rate_date)
       DO UPDATE SET rate = EXCLUDED.rate, source = EXCLUDED.source`,
      [rateDate, rate.toFixed(6), priceProvider.name]
    );
    summary.fxUpdated++;
  } catch (err) {
    // Pra-migrasi (mis. tabel fx_rates belum ada): jangan bocorkan pesan
    // SQL mentah ke UI; naikkan sebagai kebutuhan migrasi agar API
    // membalas banner Indonesia yang jelas.
    if (isMissingSchemaError(err)) throw new MigrationRequiredError();
    summary.priceErrors.push("kurs USD/IDR gagal diperbarui dari penyedia publik");
  }

  let rows: Record<string, unknown>[];
  try {
    rows = (await sqlClient.query(
    `SELECT a.id, a.user_id AS "userId", a.type, a.symbol, a.currency,
            a.price_source AS "priceSource", u.currency AS "baseCurrency",
            u.timezone
     FROM duitku.assets a
     JOIN duitku.users u ON u.id = a.user_id
     WHERE ($1::uuid IS NULL OR a.user_id = $1::uuid)`,
    [onlyUserId ?? null]
    )) as unknown as Record<string, unknown>[];
  } catch (err) {
    if (isMissingSchemaError(err)) throw new MigrationRequiredError();
    throw err;
  }
  const assets: AutoAsset[] = rows
    .map((r) => ({
      id: String(r.id),
      userId: String(r.userId),
      type: String(r.type),
      symbol: String(r.symbol),
      currency: String(r.currency).trim(),
      priceSource: String(r.priceSource),
      baseCurrency: String(r.baseCurrency).trim() || "IDR",
      timezone: String(r.timezone),
    }))
    .filter((a) => isAutoPriceSource(a.priceSource));

  const fxCache = new Map<string, number>();
  const fxFor = async (base: string, quote: string): Promise<number> => {
    if (base === quote) return 1;
    const key = `${base}->${quote}`;
    const cached = fxCache.get(key);
    if (cached) return cached;
    const rate = await priceProvider.fetchFxRate(base, quote);
    fxCache.set(key, rate);
    const rateDate = zonedDateString(now, "Asia/Jakarta");
    await sqlClient
      .query(
        `INSERT INTO duitku.fx_rates (base_currency, quote_currency, rate_date, rate, source)
         VALUES ($1, $2, $3::date, $4::numeric, $5)
         ON CONFLICT (base_currency, quote_currency, rate_date)
         DO UPDATE SET rate = EXCLUDED.rate, source = EXCLUDED.source`,
        [base, quote, rateDate, rate.toFixed(6), priceProvider.name]
      )
      .catch((err) => {
        if (isMissingSchemaError(err)) throw new MigrationRequiredError();
        // Kegagalan simpan kurs non-skema tidak menggagalkan harga aset.
      });
    return rate;
  };

  // Kripto dikelompokkan per mata uang aset agar satu panggilan per grup.
  const cryptoByCurrency = new Map<string, AutoAsset[]>();
  for (const asset of assets) {
    if (asset.type === "crypto") {
      const arr = cryptoByCurrency.get(asset.currency) ?? [];
      arr.push(asset);
      cryptoByCurrency.set(asset.currency, arr);
    } else {
      summary.priceErrors.push(
        `${asset.symbol}: harga otomatis untuk tipe ${asset.type} belum didukung sumber publik; gunakan harga manual`
      );
    }
  }

  for (const [currency, group] of cryptoByCurrency) {
    let prices: Map<string, number>;
    try {
      prices = await priceProvider.fetchCryptoPrices(
        group.map((a) => a.symbol),
        currency
      );
    } catch (err) {
      if (isMissingSchemaError(err)) throw new MigrationRequiredError();
      summary.priceErrors.push(
        `kripto ${currency}: gagal mengambil harga dari penyedia publik`
      );
      continue;
    }
    for (const asset of group) {
      const price = prices.get(asset.symbol.trim().toUpperCase());
      if (!price) {
        summary.priceErrors.push(
          `${asset.symbol}: harga tidak ditemukan di CoinGecko untuk ${currency}`
        );
        continue;
      }
      try {
        const fx = await fxFor(asset.currency, asset.baseCurrency);
        const priceDate = zonedDateString(now, asset.timezone);
        await sqlClient.query(
          `WITH upd AS (
             UPDATE duitku.assets
             SET last_price = $3::numeric, last_fx_rate = $4::numeric,
                 last_price_at = $5::timestamptz
             WHERE id = $1::uuid AND user_id = $2::uuid
             RETURNING id
           )
           INSERT INTO duitku.price_history (asset_id, price_date, close_price, source, fx_rate)
           SELECT id, $6::date, $3::numeric, $7, $4::numeric FROM upd
           ON CONFLICT (asset_id, price_date)
           DO UPDATE SET close_price = EXCLUDED.close_price,
                         source = EXCLUDED.source, fx_rate = EXCLUDED.fx_rate`,
          [
            asset.id,
            asset.userId,
            price.toFixed(10),
            fx.toFixed(6),
            now.toISOString(),
            priceDate,
            priceProvider.name,
          ]
        );
        summary.pricesUpdated++;
      } catch (err) {
        if (err instanceof MigrationRequiredError || isMissingSchemaError(err)) {
          throw new MigrationRequiredError();
        }
        summary.priceErrors.push(`${asset.symbol}: gagal menyimpan harga`);
      }
    }
  }
}

async function runStalePrices(
  user: CronUser,
  now: Date,
  today: string,
  summary: CronSummary
): Promise<void> {
  if (!user.prefs.stalePriceAlerts) return;
  const rows = (await sqlClient.query(
    `SELECT a.id, a.symbol, a.last_price_at AS "lastPriceAt"
     FROM duitku.assets a
     WHERE a.user_id = $1::uuid
       AND EXISTS (SELECT 1 FROM duitku.investment_transactions it
                   WHERE it.asset_id = a.id AND it.user_id = a.user_id
                     AND it.deleted_at IS NULL)`,
    [user.id]
  )) as unknown as Record<string, unknown>[];
  for (const asset of rows) {
    const lastPriceAt = asset.lastPriceAt
      ? new Date(String(asset.lastPriceAt))
      : null;
    if (!isPriceStale(lastPriceAt, now)) continue;
    const created = await createNotification(user.id, {
      kind: "stale_price",
      title: `Harga ${asset.symbol} sudah usang`,
      body: lastPriceAt
        ? `Harga ${asset.symbol} terakhir diperbarui ${dateOnly(lastPriceAt.toISOString())}. Perbarui agar nilai portofolio akurat.`
        : `Harga ${asset.symbol} belum pernah dicatat. Isi harga kini agar nilai portofolio akurat.`,
      dedupeKey: `stale:${asset.id}:${isoWeekKey(today)}`,
      link: "/investments",
      push: false,
    });
    if (created) summary.stalePriceAlerts++;
  }
}

// ---------------------------------------------------------------------- main
export async function runCronJobs(now = new Date()): Promise<CronSummary> {
  const summary: CronSummary = {
    users: 0,
    recurringCreated: 0,
    recurringSkipped: 0,
    billsNextCreated: 0,
    billReminders: 0,
    budgetAlerts: 0,
    budgetsCopied: 0,
    dcaReminders: 0,
    summaries: 0,
    stalePriceAlerts: 0,
    pricesUpdated: 0,
    priceErrors: [],
    fxUpdated: 0,
    emailsSent: 0,
    emailsSkipped: 0,
    emailsFailed: 0,
    errors: [],
  };

  let jobRunId: string | null = null;
  try {
    const rows = (await sqlClient.query(
      `INSERT INTO duitku.job_runs (job_name, status) VALUES ('cron', 'running')
       RETURNING id`
    )) as unknown as Record<string, unknown>[];
    jobRunId = rows[0] ? String(rows[0].id) : null;
  } catch (err) {
    if (isMissingSchemaError(err)) throw new MigrationRequiredError();
    throw err;
  }

  try {
    const users = await loadUsers();
    summary.users = users.length;
    if (!emailConfigured()) {
      // Dicatat sekali di hasil agar jelas email belum aktif.
      summary.errors.push("email: RESEND_API_KEY/EMAIL_FROM belum diatur, email dilewati");
    }

    // Harga dulu agar peringatan harga usang memakai data terbaru.
    await refreshAutoPrices(now, summary).catch((err) => {
      summary.priceErrors.push(
        err instanceof MigrationRequiredError || isMissingSchemaError(err)
          ? MIGRATION_REQUIRED_MESSAGE
          : "Harga otomatis gagal diperbarui"
      );
    });

    for (const user of users) {
      const today = zonedDateString(now, user.settings.timezone);
      const steps: [string, () => Promise<void>][] = [
        ["recurring", () => runRecurring(user, today, summary)],
        ["bills", () => runBills(user, today, summary)],
        ["budgets", () => runBudgets(user, now, summary)],
        ["dca", () => runDca(user, today, summary)],
        ["summaries", () => runSummaries(user, now, today, summary)],
        ["stale_prices", () => runStalePrices(user, now, today, summary)],
      ];
      for (const [name, step] of steps) {
        try {
          await step();
        } catch (err) {
          if (isMissingSchemaError(err)) throw new MigrationRequiredError();
          console.error(`cron step ${name} gagal:`, err);
          summary.errors.push(`${name}: gagal dijalankan`);
        }
      }
    }
  } catch (err) {
    if (jobRunId) {
      await sqlClient
        .query(
          `UPDATE duitku.job_runs SET status = 'failed', finished_at = now(),
                  summary = $2::jsonb, error = $3 WHERE id = $1::uuid`,
          [
            jobRunId,
            JSON.stringify(summary),
            err instanceof Error ? err.message : String(err),
          ]
        )
        .catch(() => {});
    }
    throw err;
  }

  if (jobRunId) {
    await sqlClient
      .query(
        `UPDATE duitku.job_runs SET status = 'ok', finished_at = now(),
                summary = $2::jsonb WHERE id = $1::uuid`,
        [jobRunId, JSON.stringify(summary)]
      )
      .catch(() => {});
  }
  return summary;
}

// Dipakai UI DCA untuk menampilkan jadwal berikutnya setelah tanggal ini.
export { nextRecurringDate };
