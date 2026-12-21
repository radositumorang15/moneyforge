import { sql } from "drizzle-orm";
import {
  pgSchema,
  jsonb,
  uuid,
  text,
  char,
  smallint,
  boolean,
  numeric,
  integer,
  date,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

export const duitkuSchema = pgSchema("duitku");

export const walletTypeEnum = duitkuSchema.enum("wallet_type", [
  "cash",
  "bank",
  "ewallet",
  "credit_card",
  "other",
]);

export const txnTypeEnum = duitkuSchema.enum("txn_type", [
  "income",
  "expense",
  "transfer",
]);

export const assetTypeEnum = duitkuSchema.enum("asset_type", [
  "stock",
  "mutual_fund",
  "gold",
  "crypto",
  "bond",
  "deposit",
  "other",
]);

export const investKindEnum = duitkuSchema.enum("invest_kind", [
  "buy",
  "sell",
  "dividend",
  "split",
  "fee",
]);

export const debtDirectionEnum = duitkuSchema.enum("debt_direction", [
  "debt",
  "receivable",
]);

export const users = duitkuSchema.table("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  // Null untuk akun yang hanya masuk lewat Google OAuth (belum punya
  // kata sandi lokal; bisa dibuat lewat lupa kata sandi / pengaturan).
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  currency: char("currency", { length: 3 }).notNull().default("IDR"),
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
  monthStartDay: smallint("month_start_day").notNull().default(1),
  theme: text("theme").notNull().default("system"),
  privacyMode: boolean("privacy_mode").notNull().default(false),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  // Verifikasi email (FR-A2). Pengguna lama di-backfill terverifikasi
  // saat migrasi pertama menambahkan kolom ini.
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  // Preferensi tampilan FR-S1: "dd MMM yyyy" | "dd/mm/yyyy", bahasa "id" | "en".
  dateFormat: text("date_format").notNull().default(sql`'dd MMM yyyy'`),
  language: text("language").notNull().default(sql`'id'`),
  notificationPrefs: jsonb("notification_prefs")
    .$type<{
      budgetAlerts: boolean;
      billReminders: boolean;
      weeklySummary: boolean;
      monthlySummary: boolean;
      stalePriceAlerts: boolean;
      dcaReminders: boolean;
    }>()
    .notNull()
    .default(sql`'{"budgetAlerts":true,"billReminders":true,"weeklySummary":false}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = duitkuSchema.table("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const passwordResetTokens = duitkuSchema.table("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wallets = duitkuSchema.table("wallets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: walletTypeEnum("type").notNull(),
  name: text("name").notNull(),
  openingBalance: numeric("opening_balance", { precision: 20, scale: 2 })
    .notNull()
    .default("0"),
  includeInTotal: boolean("include_in_total").notNull().default(true),
  creditLimit: numeric("credit_limit", { precision: 20, scale: 2 }),
  statementDay: smallint("statement_day"),
  dueDay: smallint("due_day"),
  cardLast4: text("card_last4"),
  accountNumber: text("account_number"),
  color: text("color"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = duitkuSchema.table(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: txnTypeEnum("type").notNull(),
    name: text("name").notNull(),
    parentId: uuid("parent_id"),
    icon: text("icon").notNull().default("Tag"),
    color: text("color").notNull().default("#E2541B"),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.type, t.name)]
);

/**
 * Aturan transaksi berulang (FR-T7): template income/expense/transfer
 * yang dibuat otomatis oleh cron pada nextRunDate (tanggal lokal pengguna).
 */
export const recurringRules = duitkuSchema.table("recurring_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: txnTypeEnum("type").notNull(),
  walletId: uuid("wallet_id")
    .notNull()
    .references(() => wallets.id, { onDelete: "cascade" }),
  toWalletId: uuid("to_wallet_id").references(() => wallets.id, {
    onDelete: "set null",
  }),
  categoryId: uuid("category_id").references(() => categories.id, {
    onDelete: "set null",
  }),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  merchant: text("merchant"),
  note: text("note"),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  frequency: text("frequency").notNull().default("monthly"),
  intervalCount: integer("interval_count").notNull().default(sql`1`),
  nextRunDate: date("next_run_date").notNull(),
  endDate: date("end_date"),
  lastRunDate: date("last_run_date"),
  active: boolean("active").notNull().default(sql`true`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = duitkuSchema.table("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: txnTypeEnum("type").notNull(),
  walletId: uuid("wallet_id")
    .notNull()
    .references(() => wallets.id, { onDelete: "cascade" }),
  toWalletId: uuid("to_wallet_id").references(() => wallets.id, {
    onDelete: "set null",
  }),
  categoryId: uuid("category_id").references(() => categories.id, {
    onDelete: "set null",
  }),
  // amount SELALU dalam mata uang utama pengguna (hasil konversi), agar
  // saldo/laporan/anggaran tidak berubah. Untuk transaksi mata uang asing
  // (FR-T8): currency = mata uang asal, originalAmount = nominal asal,
  // fxRate = mata uang utama per 1 unit mata uang asal,
  // amount = originalAmount x fxRate.
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }),
  originalAmount: numeric("original_amount", { precision: 20, scale: 2 }),
  fxRate: numeric("fx_rate", { precision: 20, scale: 6 }).notNull().default(sql`1`),
  // Kunci idempoten antrean offline PWA (unik per pengguna bila terisi).
  clientId: text("client_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  merchant: text("merchant"),
  note: text("note"),
  tags: text("tags").array().notNull().default([]),
  // Transaksi penyesuaian rekonsiliasi: mengubah saldo dompet, tetapi
  // dikecualikan dari laporan, anggaran, dashboard, dan alert.
  isAdjustment: boolean("is_adjustment").notNull().default(sql`false`),
  // Transaksi yang dibuat otomatis oleh aturan berulang (FR-T7).
  recurringRuleId: uuid("recurring_rule_id").references(
    () => recurringRules.id,
    { onDelete: "set null" }
  ),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Split transaksi (FR-T6): satu transaksi income/expense dipecah ke
 * beberapa kategori. Jumlah split wajib = nominal transaksi (divalidasi
 * API). Agregat per kategori (anggaran/laporan/dashboard) menghitung
 * per split; total income/expense tetap dari transaksi induk sehingga
 * tidak dobel. category_id transaksi induk = kategori split pertama
 * (untuk tampilan daftar), tetapi agregat kategori mengabaikannya bila
 * split ada.
 */
export const transactionSplits = duitkuSchema.table("transaction_splits", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Lampiran struk (maks 3 per transaksi, JPG/PNG/PDF maks 5MB).
 * Isi berkas disimpan base64 di DB (tanpa object storage); API
 * memvalidasi magic bytes + kepemilikan sebelum unduh.
 */
export const attachments = duitkuSchema.table("attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  dataBase64: text("data_base64").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Bukti eksekusi aturan berulang; PK (rule, tanggal) = idempoten cron. */
export const recurringExecutions = duitkuSchema.table("recurring_executions", {
  ruleId: uuid("rule_id")
    .notNull()
    .references(() => recurringRules.id, { onDelete: "cascade" }),
  runDate: date("run_date").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  transactionId: uuid("transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notes = duitkuSchema.table("notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  noteDate: date("note_date").notNull().defaultNow(),
  pinned: boolean("pinned").notNull().default(sql`false`),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  transactionId: uuid("transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const budgets = duitkuSchema.table(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "cascade",
    }),
    period: date("period").notNull(),
    amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
    rollover: boolean("rollover").notNull().default(false),
    // Sisa anggaran periode sebelumnya yang dibawa masuk (rollover).
    // Batas efektif = amount + rolloverAmount.
    rolloverAmount: numeric("rollover_amount", { precision: 20, scale: 2 })
      .notNull()
      .default(sql`0`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.categoryId, t.period)]
);

export const goals = duitkuSchema.table("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  targetAmount: numeric("target_amount", { precision: 20, scale: 2 }).notNull(),
  currentAmount: numeric("current_amount", { precision: 20, scale: 2 })
    .notNull()
    .default("0"),
  deadline: date("deadline"),
  icon: text("icon").notNull().default("Target"),
  color: text("color").notNull().default("#E2541B"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const goalContributions = duitkuSchema.table("goal_contributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  goalId: uuid("goal_id")
    .notNull()
    .references(() => goals.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  walletId: uuid("wallet_id").references(() => wallets.id, {
    onDelete: "set null",
  }),
  // Transaksi dompet yang mengurangi saldo saat kontribusi dicatat.
  transactionId: uuid("transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  note: text("note"),
  contributedAt: timestamp("contributed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const bills = duitkuSchema.table("bills", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  dueDate: date("due_date").notNull(),
  frequency: text("frequency").notNull().default("monthly"),
  reminderDays: smallint("reminder_days").notNull().default(sql`1`),
  categoryId: uuid("category_id").references(() => categories.id, {
    onDelete: "set null",
  }),
  walletId: uuid("wallet_id").references(() => wallets.id, {
    onDelete: "set null",
  }),
  paidTransactionId: uuid("paid_transaction_id").references(
    () => transactions.id,
    { onDelete: "set null" }
  ),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const debts = duitkuSchema.table("debts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  direction: debtDirectionEnum("direction").notNull(),
  counterparty: text("counterparty").notNull(),
  principal: numeric("principal", { precision: 20, scale: 2 }).notNull(),
  paidAmount: numeric("paid_amount", { precision: 20, scale: 2 })
    .notNull()
    .default("0"),
  dueDate: date("due_date"),
  note: text("note"),
  // Cicilan (FR-D2): tenor, interval, angsuran per periode, bunga tahunan %.
  installmentCount: integer("installment_count"),
  installmentInterval: text("installment_interval").notNull().default(sql`'monthly'`),
  installmentAmount: numeric("installment_amount", { precision: 20, scale: 2 }),
  interestRate: numeric("interest_rate", { precision: 8, scale: 4 })
    .notNull()
    .default(sql`0`),
  firstDueDate: date("first_due_date"),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const debtPayments = duitkuSchema.table("debt_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  debtId: uuid("debt_id")
    .notNull()
    .references(() => debts.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  walletId: uuid("wallet_id").references(() => wallets.id, {
    onDelete: "set null",
  }),
  // Transaksi dompet pembayaran (pengeluaran utang / pemasukan piutang).
  transactionId: uuid("transaction_id").references(() => transactions.id, {
    onDelete: "set null",
  }),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
});

export const portfolios = duitkuSchema.table("portfolios", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  broker: text("broker"),
  costMethod: text("cost_method").notNull().default("average"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assets = duitkuSchema.table(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: assetTypeEnum("type").notNull(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("IDR"),
    priceSource: text("price_source").notNull().default("manual"),
    lastPrice: numeric("last_price", { precision: 28, scale: 10 }),
    // Kurs mata uang aset -> mata uang utama saat harga terakhir dicatat.
    // lastPrice disimpan dalam mata uang aset; nilai pasar = unit x harga x kurs ini.
    lastFxRate: numeric("last_fx_rate", { precision: 20, scale: 6 })
      .notNull()
      .default(sql`1`),
    lastPriceAt: timestamp("last_price_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.type, t.symbol)]
);

export const investmentTransactions = duitkuSchema.table(
  "investment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    portfolioId: uuid("portfolio_id")
      .notNull()
      .references(() => portfolios.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    kind: investKindEnum("kind").notNull(),
    quantity: numeric("quantity", { precision: 28, scale: 10 })
      .notNull()
      .default("0"),
    price: numeric("price", { precision: 28, scale: 10 }).notNull().default("0"),
    fee: numeric("fee", { precision: 20, scale: 2 }).notNull().default("0"),
    tax: numeric("tax", { precision: 20, scale: 2 }).notNull().default("0"),
    fxRate: numeric("fx_rate", { precision: 20, scale: 6 }).notNull().default("1"),
    sourceWalletId: uuid("source_wallet_id").references(() => wallets.id, {
      onDelete: "set null",
    }),
    // Transaksi dompet cermin arus kas investasi; dihapus (soft) bersama
    // transaksi investasi ini agar saldo dompet kembali.
    walletTransactionId: uuid("wallet_transaction_id").references(
      () => transactions.id,
      { onDelete: "set null" }
    ),
    executedAt: timestamp("executed_at", { withTimezone: true }).notNull(),
    note: text("note"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  }
);

export const priceHistory = duitkuSchema.table("price_history", {
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "cascade" }),
  priceDate: date("price_date").notNull(),
  closePrice: numeric("close_price", { precision: 28, scale: 10 }).notNull(),
  source: text("source").notNull().default("manual"),
  // Kurs mata uang aset -> mata uang utama pemilik saat harga dicatat.
  fxRate: numeric("fx_rate", { precision: 20, scale: 6 }).notNull().default(sql`1`),
});

export const notifications = duitkuSchema.table("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  // Kunci dedupe per pengguna (unik parsial): cron aman dijalankan berulang.
  dedupeKey: text("dedupe_key"),
  // Rute tujuan saat notifikasi diketuk, mis. "/bills".
  link: text("link"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Pengingat setoran rutin / DCA (FR-I11). */
export const dcaReminders = duitkuSchema.table("dca_reminders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  assetId: uuid("asset_id").references(() => assets.id, { onDelete: "set null" }),
  portfolioId: uuid("portfolio_id").references(() => portfolios.id, {
    onDelete: "set null",
  }),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  frequency: text("frequency").notNull().default("monthly"),
  intervalCount: integer("interval_count").notNull().default(sql`1`),
  nextRunDate: date("next_run_date").notNull(),
  reminderDays: smallint("reminder_days").notNull().default(sql`1`),
  endDate: date("end_date"),
  active: boolean("active").notNull().default(sql`true`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Langganan Web Push per perangkat/browser (FR-N2). */
export const pushSubscriptions = duitkuSchema.table("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Kurs harian tersimpan (FR-I12), mis. USD -> IDR. */
export const fxRates = duitkuSchema.table("fx_rates", {
  baseCurrency: char("base_currency", { length: 3 }).notNull(),
  quoteCurrency: char("quote_currency", { length: 3 }).notNull(),
  rateDate: date("rate_date").notNull(),
  rate: numeric("rate", { precision: 20, scale: 6 }).notNull(),
  source: text("source").notNull().default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Catatan setiap menjalankan job terjadwal (cron) untuk audit/debug. */
export const jobRuns = duitkuSchema.table("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobName: text("job_name").notNull(),
  status: text("status").notNull().default("running"),
  summary: jsonb("summary").$type<Record<string, unknown>>(),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** Token verifikasi email (hash SHA-256, sekali pakai, kedaluwarsa). */
export const emailVerificationTokens = duitkuSchema.table("email_verification_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Akun OAuth tertaut (FR-A1 Google): satu baris per provider+subjek. */
export const authAccounts = duitkuSchema.table(
  "auth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.provider, t.providerAccountId)]
);

/**
 * Jejak audit perubahan penting. user_id SENGAJA tanpa FK agar catatan
 * penghapusan akun tetap tersimpan setelah baris pengguna hilang.
 */
export const auditLog = duitkuSchema.table("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Hit rate-limit endpoint auth (global antar instance serverless). */
export const rateLimitHits = duitkuSchema.table("rate_limit_hits", {
  id: uuid("id").primaryKey().defaultRandom(),
  bucketKey: text("bucket_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
