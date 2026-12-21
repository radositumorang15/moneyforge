import { neon } from "@neondatabase/serverless";
import * as fs from "fs";
import * as path from "path";

// Load .env.local if present
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const val = match[2].trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const sql = neon(process.env.DATABASE_URL!);

async function main() {
  console.log("Applying duitku schema to target Neon database...");
  await sql`
DO $mig$
BEGIN
  CREATE SCHEMA IF NOT EXISTS duitku;

  BEGIN CREATE TYPE duitku.wallet_type AS ENUM ('cash','bank','ewallet','credit_card','other'); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN CREATE TYPE duitku.txn_type AS ENUM ('income','expense','transfer'); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN CREATE TYPE duitku.asset_type AS ENUM ('stock','mutual_fund','gold','crypto','bond','deposit','other'); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN CREATE TYPE duitku.invest_kind AS ENUM ('buy','sell','dividend','split','fee'); EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN CREATE TYPE duitku.debt_direction AS ENUM ('debt','receivable'); EXCEPTION WHEN duplicate_object THEN NULL; END;

  CREATE TABLE IF NOT EXISTS duitku.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    name text NOT NULL,
    avatar_url text,
    currency char(3) NOT NULL DEFAULT 'IDR',
    timezone text NOT NULL DEFAULT 'Asia/Jakarta',
    month_start_day smallint NOT NULL DEFAULT 1 CHECK (month_start_day BETWEEN 1 AND 31),
    theme text NOT NULL DEFAULT 'system',
    privacy_mode boolean NOT NULL DEFAULT false,
    onboarding_completed boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  ALTER TABLE duitku.users DROP CONSTRAINT IF EXISTS users_month_start_day_check;
  ALTER TABLE duitku.users ADD CONSTRAINT users_month_start_day_check CHECK (month_start_day BETWEEN 1 AND 31);

  CREATE TABLE IF NOT EXISTS duitku.sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_sessions_user ON duitku.sessions (user_id);

  CREATE TABLE IF NOT EXISTS duitku.wallets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    type duitku.wallet_type NOT NULL,
    name text NOT NULL,
    opening_balance numeric(20,2) NOT NULL DEFAULT 0,
    include_in_total boolean NOT NULL DEFAULT true,
    credit_limit numeric(20,2),
    statement_day smallint,
    due_day smallint,
    card_last4 text,
    color text,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_wallets_user ON duitku.wallets (user_id) WHERE archived_at IS NULL;

  CREATE TABLE IF NOT EXISTS duitku.categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    type duitku.txn_type NOT NULL CHECK (type IN ('income','expense')),
    name text NOT NULL,
    parent_id uuid REFERENCES duitku.categories(id) ON DELETE SET NULL,
    icon text NOT NULL DEFAULT 'Tag',
    color text NOT NULL DEFAULT '#E2541B',
    sort_order integer NOT NULL DEFAULT 0,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, type, name)
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_categories_user ON duitku.categories (user_id, type) WHERE archived_at IS NULL;

  CREATE TABLE IF NOT EXISTS duitku.transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    type duitku.txn_type NOT NULL,
    wallet_id uuid NOT NULL REFERENCES duitku.wallets(id) ON DELETE CASCADE,
    to_wallet_id uuid REFERENCES duitku.wallets(id) ON DELETE SET NULL,
    category_id uuid REFERENCES duitku.categories(id) ON DELETE SET NULL,
    amount numeric(20,2) NOT NULL CHECK (amount > 0),
    occurred_at timestamptz NOT NULL,
    merchant text,
    note text CHECK (char_length(note) <= 1000),
    tags text[] NOT NULL DEFAULT '{}',
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((type = 'transfer') = (to_wallet_id IS NOT NULL))
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_txns_user_date ON duitku.transactions (user_id, occurred_at DESC) WHERE deleted_at IS NULL;
  CREATE INDEX IF NOT EXISTS idx_duitku_txns_user_cat_date ON duitku.transactions (user_id, category_id, occurred_at) WHERE deleted_at IS NULL;
  CREATE INDEX IF NOT EXISTS idx_duitku_txns_wallet_date ON duitku.transactions (wallet_id, occurred_at) WHERE deleted_at IS NULL;
  CREATE INDEX IF NOT EXISTS idx_duitku_txns_fts ON duitku.transactions USING gin (to_tsvector('simple', coalesce(merchant,'') || ' ' || coalesce(note,'')));

  CREATE TABLE IF NOT EXISTS duitku.notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    title text NOT NULL,
    body text NOT NULL,
    note_date date NOT NULL DEFAULT current_date,
    transaction_id uuid REFERENCES duitku.transactions(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_notes_user ON duitku.notes (user_id, note_date DESC);

  CREATE TABLE IF NOT EXISTS duitku.budgets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    category_id uuid REFERENCES duitku.categories(id) ON DELETE CASCADE,
    period date NOT NULL,
    amount numeric(20,2) NOT NULL CHECK (amount >= 0),
    rollover boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, category_id, period)
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_budgets_user_period ON duitku.budgets (user_id, period);

  CREATE TABLE IF NOT EXISTS duitku.goals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    target_amount numeric(20,2) NOT NULL CHECK (target_amount > 0),
    current_amount numeric(20,2) NOT NULL DEFAULT 0,
    deadline date,
    icon text NOT NULL DEFAULT 'Target',
    color text NOT NULL DEFAULT '#E2541B',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_goals_user ON duitku.goals (user_id);

  CREATE TABLE IF NOT EXISTS duitku.goal_contributions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    goal_id uuid NOT NULL REFERENCES duitku.goals(id) ON DELETE CASCADE,
    amount numeric(20,2) NOT NULL CHECK (amount > 0),
    wallet_id uuid REFERENCES duitku.wallets(id) ON DELETE SET NULL,
    note text,
    contributed_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS duitku.bills (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    amount numeric(20,2) NOT NULL CHECK (amount > 0),
    due_date date NOT NULL,
    frequency text NOT NULL DEFAULT 'monthly',
    category_id uuid REFERENCES duitku.categories(id) ON DELETE SET NULL,
    wallet_id uuid REFERENCES duitku.wallets(id) ON DELETE SET NULL,
    paid_transaction_id uuid REFERENCES duitku.transactions(id) ON DELETE SET NULL,
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_bills_user ON duitku.bills (user_id, due_date);

  CREATE TABLE IF NOT EXISTS duitku.debts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    direction duitku.debt_direction NOT NULL,
    counterparty text NOT NULL,
    principal numeric(20,2) NOT NULL CHECK (principal > 0),
    paid_amount numeric(20,2) NOT NULL DEFAULT 0,
    due_date date,
    note text,
    settled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_debts_user ON duitku.debts (user_id);

  CREATE TABLE IF NOT EXISTS duitku.debt_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    debt_id uuid NOT NULL REFERENCES duitku.debts(id) ON DELETE CASCADE,
    amount numeric(20,2) NOT NULL CHECK (amount > 0),
    wallet_id uuid REFERENCES duitku.wallets(id) ON DELETE SET NULL,
    paid_at timestamptz NOT NULL DEFAULT now(),
    note text
  );

  CREATE TABLE IF NOT EXISTS duitku.portfolios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    broker text,
    cost_method text NOT NULL DEFAULT 'average',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_portfolios_user ON duitku.portfolios (user_id);

  CREATE TABLE IF NOT EXISTS duitku.assets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    type duitku.asset_type NOT NULL,
    symbol text NOT NULL,
    name text NOT NULL,
    currency char(3) NOT NULL DEFAULT 'IDR',
    price_source text NOT NULL DEFAULT 'manual',
    last_price numeric(28,10),
    last_price_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, type, symbol)
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_assets_user ON duitku.assets (user_id);

  CREATE TABLE IF NOT EXISTS duitku.investment_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    portfolio_id uuid NOT NULL REFERENCES duitku.portfolios(id) ON DELETE CASCADE,
    asset_id uuid NOT NULL REFERENCES duitku.assets(id) ON DELETE CASCADE,
    kind duitku.invest_kind NOT NULL,
    quantity numeric(28,10) NOT NULL DEFAULT 0,
    price numeric(28,10) NOT NULL DEFAULT 0,
    fee numeric(20,2) NOT NULL DEFAULT 0,
    tax numeric(20,2) NOT NULL DEFAULT 0,
    fx_rate numeric(20,6) NOT NULL DEFAULT 1,
    source_wallet_id uuid REFERENCES duitku.wallets(id) ON DELETE SET NULL,
    executed_at timestamptz NOT NULL,
    note text,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_inv_txns_lookup ON duitku.investment_transactions (portfolio_id, asset_id, executed_at) WHERE deleted_at IS NULL;

  CREATE TABLE IF NOT EXISTS duitku.price_history (
    asset_id uuid NOT NULL REFERENCES duitku.assets(id) ON DELETE CASCADE,
    price_date date NOT NULL,
    close_price numeric(28,10) NOT NULL,
    source text NOT NULL DEFAULT 'manual',
    PRIMARY KEY (asset_id, price_date)
  );

  CREATE TABLE IF NOT EXISTS duitku.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    kind text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_notifications_user ON duitku.notifications (user_id, created_at DESC);

  -- Kolom & tabel tambahan (idempoten; aman dijalankan berulang kali,
  -- termasuk pada database yang sudah terisi data).
  ALTER TABLE duitku.wallets ADD COLUMN IF NOT EXISTS account_number text;
  ALTER TABLE duitku.bills ADD COLUMN IF NOT EXISTS reminder_days smallint NOT NULL DEFAULT 1;
  ALTER TABLE duitku.notes ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
  ALTER TABLE duitku.notes ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
  ALTER TABLE duitku.users ADD COLUMN IF NOT EXISTS notification_prefs jsonb NOT NULL
    DEFAULT '{"budgetAlerts":true,"billReminders":true,"weeklySummary":false}'::jsonb;

  CREATE TABLE IF NOT EXISTS duitku.password_reset_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES duitku.users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_duitku_password_reset_tokens_user
    ON duitku.password_reset_tokens (user_id);

  CREATE OR REPLACE VIEW duitku.wallet_balances AS
  SELECT
    w.id AS wallet_id,
    w.user_id,
    w.opening_balance
    + COALESCE(SUM(
        CASE
          WHEN t.type = 'income' AND t.wallet_id = w.id THEN t.amount
          WHEN t.type = 'expense' AND t.wallet_id = w.id THEN -t.amount
          WHEN t.type = 'transfer' AND t.wallet_id = w.id THEN -t.amount
          WHEN t.type = 'transfer' AND t.to_wallet_id = w.id THEN t.amount
          ELSE 0
        END
      ), 0) AS balance
  FROM duitku.wallets w
  LEFT JOIN duitku.transactions t
    ON (t.wallet_id = w.id OR t.to_wallet_id = w.id)
    AND t.deleted_at IS NULL
  GROUP BY w.id;
END $mig$;
  `;
  const rows = await sql`
    SELECT table_name, table_type
    FROM information_schema.tables
    WHERE table_schema = 'duitku'
    ORDER BY table_name
  `;
  console.log(`Success! ${rows.length} objects in duitku schema.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
