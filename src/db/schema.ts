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
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  currency: char("currency", { length: 3 }).notNull().default("IDR"),
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
  monthStartDay: smallint("month_start_day").notNull().default(1),
  theme: text("theme").notNull().default("system"),
  privacyMode: boolean("privacy_mode").notNull().default(false),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  notificationPrefs: jsonb("notification_prefs")
    .$type<{ budgetAlerts: boolean; billReminders: boolean; weeklySummary: boolean }>()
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
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  merchant: text("merchant"),
  note: text("note"),
  tags: text("tags").array().notNull().default([]),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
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
});

export const notifications = duitkuSchema.table("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
