-- =====================================================================
--  Revelio — PostgreSQL schema  ("Reveal every đồng.")
--  Money: bigint VND (no floats). Sign: negative = money leaves wallet,
--  positive = money enters wallet (same convention as the Excel sheet).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS finance;
SET search_path = finance, public;

-- ---------------------------------------------------------------------
-- 1. ENUMS
-- ---------------------------------------------------------------------
CREATE TYPE wallet_type AS ENUM (
  'cash', 'bank', 'ewallet', 'savings', 'investment', 'credit_card'
);

-- Loại giao dịch: quyết định số tiền có được tính là "chi tiêu thật" hay không
CREATE TYPE txn_type AS ENUM (
  'expense',       -- chi tiêu thật
  'income',        -- thu nhập thật
  'transfer',      -- chuyển tiền giữa các ví của mình (không phải chi tiêu)
  'card_payment',  -- trả nợ thẻ tín dụng (không phải chi tiêu)
  'adjustment'     -- điều chỉnh số dư (đối soát, số liệu mang từ sheet)
);

-- Loại hình chi tiêu (spending nature)
CREATE TYPE spending_nature AS ENUM (
  'essential',      -- thiết yếu: ăn uống cơ bản, nhà, điện nước, y tế
  'discretionary',  -- tùy ý / mong muốn: mua sắm, giải trí, cafe
  'obligation',     -- nghĩa vụ: trả nợ, trả góp, phí thẻ, gia đình
  'saving',         -- tích lũy / đầu tư
  'other'
);

-- Tính chất chi phí
CREATE TYPE cost_behavior AS ENUM ('fixed', 'variable');

CREATE TYPE flow_kind AS ENUM ('expense', 'income', 'transfer');

CREATE TYPE txn_source AS ENUM ('manual', 'import', 'subscription', 'system');

-- ---------------------------------------------------------------------
-- 2. WALLETS (ví / tài khoản / thẻ)
-- ---------------------------------------------------------------------
CREATE TABLE wallets (
  id            smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code          text        NOT NULL UNIQUE,            -- 'cash', 'cc_scb'
  name          text        NOT NULL UNIQUE,            -- 'Credit Card (Sacombank)'
  short_name    text        NOT NULL,
  wallet_type   wallet_type NOT NULL,
  institution   text,                                   -- 'Sacombank', 'MoMo'
  is_spendable  boolean     NOT NULL DEFAULT false,     -- tính vào "Liquid"
  allow_in_ledger boolean   NOT NULL DEFAULT true,      -- có trong dropdown Payment của Expenses
                                                        -- (sheet: VCB Saving không có; vẫn dùng được cho Transfer/Income)
  market_value  bigint,                                 -- giá trị thị trường (NAV) nhập tay, chỉ cho investment
  market_value_on date,
  credit_limit  bigint,                                 -- chỉ cho thẻ tín dụng
  color         text,
  sort_order    smallint    NOT NULL DEFAULT 0,
  archived_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_limit_only_for_cards CHECK (
    (wallet_type = 'credit_card' AND credit_limit IS NOT NULL AND credit_limit > 0)
    OR (wallet_type <> 'credit_card' AND credit_limit IS NULL)
  ),
  CONSTRAINT market_value_only_investment CHECK (market_value IS NULL OR wallet_type = 'investment'),
  CONSTRAINT cards_not_spendable_cash CHECK (NOT (wallet_type = 'credit_card' AND is_spendable))
);

-- Tên khác dùng khi import (vd 'cas' -> Cash, 'Banking (Vietcombank)' -> vcb)
CREATE TABLE wallet_aliases (
  alias      citext   PRIMARY KEY,
  wallet_id  smallint NOT NULL REFERENCES wallets(id)
);

-- Số dư đầu năm của từng ví (dùng năm sau năm khác)
CREATE TABLE wallet_year_openings (
  wallet_id        smallint NOT NULL REFERENCES wallets(id),
  year             smallint NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  opening_balance  bigint   NOT NULL,
  note             text,
  PRIMARY KEY (wallet_id, year)
);

-- ---------------------------------------------------------------------
-- 3. CLASSIFICATION — nhóm chi tiêu > danh mục > danh mục con, + tags
-- ---------------------------------------------------------------------
CREATE TABLE category_groups (
  id          smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text      NOT NULL UNIQUE,     -- 'food', 'housing'
  name        text      NOT NULL,            -- 'Food & Dining'
  name_vi     text      NOT NULL,            -- 'Ăn uống'
  flow        flow_kind NOT NULL DEFAULT 'expense',
  color       text,
  icon        text,
  sort_order  smallint  NOT NULL DEFAULT 0,
  archived_at timestamptz
);

CREATE TABLE categories (
  id                smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id          smallint        NOT NULL REFERENCES category_groups(id),
  parent_id         smallint        REFERENCES categories(id),  -- danh mục con (tùy chọn)
  code              text            NOT NULL UNIQUE,
  name              text            NOT NULL UNIQUE,            -- tên giống sheet: 'Coffee & Drinks'
  name_vi           text,
  default_type      txn_type        NOT NULL DEFAULT 'expense',
  default_nature    spending_nature NOT NULL DEFAULT 'other',
  default_behavior  cost_behavior   NOT NULL DEFAULT 'variable',
  color             text,
  icon              text,
  sort_order        smallint        NOT NULL DEFAULT 0,
  archived_at       timestamptz,
  CONSTRAINT no_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE TABLE category_aliases (
  alias        citext   PRIMARY KEY,   -- 'Ambigous cost', 'Dept', 'Traveling'
  category_id  smallint NOT NULL REFERENCES categories(id)
);

-- Tags tự do: 'Tết 2026', 'chuyển nhà', 'du lịch Đà Lạt'
CREATE TABLE tags (
  id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name   citext NOT NULL UNIQUE,
  color  text
);

-- ---------------------------------------------------------------------
-- 4. IMPORT TRACKING
-- ---------------------------------------------------------------------
CREATE TABLE import_batches (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file_name     text        NOT NULL,
  file_sha256   text        NOT NULL,
  year          smallint    NOT NULL,
  mode          text        NOT NULL CHECK (mode IN ('merge', 'replace_months')),
  status        text        NOT NULL DEFAULT 'preview'
                CHECK (status IN ('preview', 'committed', 'undone', 'failed')),
  rows_total    integer     NOT NULL DEFAULT 0,
  rows_new      integer     NOT NULL DEFAULT 0,
  rows_updated  integer     NOT NULL DEFAULT 0,
  rows_skipped  integer     NOT NULL DEFAULT 0,
  warnings      jsonb       NOT NULL DEFAULT '[]',
  reconciliation jsonb,                    -- sheet vs app, từng chỉ số (§6.5)
  uploaded_at   timestamptz NOT NULL DEFAULT now(),
  committed_at  timestamptz
);

-- Dòng gốc trong sheet — giữ lại để truy vết mọi con số
CREATE TABLE import_rows (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id    integer NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  sheet_name  text    NOT NULL,
  row_number  integer NOT NULL,
  raw         jsonb   NOT NULL,           -- {date, description, category, payment, amount, extra}
  status      text    NOT NULL CHECK (status IN ('new', 'updated', 'unchanged', 'skipped', 'error')),
  message     text,
  UNIQUE (batch_id, sheet_name, row_number)
);

-- ---------------------------------------------------------------------
-- 5. SUBSCRIPTIONS
-- ---------------------------------------------------------------------
CREATE TABLE subscriptions (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service        text     NOT NULL,
  amount         bigint   NOT NULL CHECK (amount >= 0),     -- giá / tháng
  billing_day    smallint NOT NULL CHECK (billing_day BETWEEN 1 AND 31),
  wallet_id      smallint REFERENCES wallets(id),
  category_id    smallint REFERENCES categories(id),
  account_label  text,
  active         boolean  NOT NULL DEFAULT true,
  started_on     date,
  ended_on       date
);

-- ---------------------------------------------------------------------
-- 6. TRANSACTIONS (mỗi dòng trong sheet tháng = 1 dòng ở đây)
-- ---------------------------------------------------------------------
CREATE TABLE transactions (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  txn_date           date            NOT NULL,
  seq                smallint        NOT NULL DEFAULT 1,   -- thứ tự trong ngày
  description        text            NOT NULL DEFAULT '',
  note               text,
  wallet_id          smallint        NOT NULL REFERENCES wallets(id),
  category_id        smallint        REFERENCES categories(id),
  amount             bigint          NOT NULL CHECK (amount <> 0),
  txn_type           txn_type        NOT NULL,
  nature             spending_nature,          -- NULL = lấy mặc định của category
  behavior           cost_behavior,            -- NULL = lấy mặc định của category
  merchant           text,
  transfer_group_id  uuid,                     -- nối 2 chân của 1 lần chuyển tiền
  subscription_id    integer REFERENCES subscriptions(id),
  source             txn_source      NOT NULL DEFAULT 'manual',
  import_batch_id    integer REFERENCES import_batches(id),
  import_row_id      bigint  REFERENCES import_rows(id),
  import_key         text UNIQUE,              -- chống trùng khi upload lại
  voided_at          timestamptz,              -- không xóa cứng, chỉ void
  void_reason        text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT transfer_needs_group CHECK (
    txn_type NOT IN ('transfer', 'card_payment') OR transfer_group_id IS NOT NULL
  ),
  CONSTRAINT adjustment_needs_note CHECK (
    txn_type <> 'adjustment' OR coalesce(note, '') <> ''
  ),
  CONSTRAINT category_required_for_real_flows CHECK (
    txn_type NOT IN ('expense', 'income') OR category_id IS NOT NULL
  )
);

CREATE INDEX transactions_date_idx          ON transactions (txn_date) WHERE voided_at IS NULL;
CREATE INDEX transactions_wallet_date_idx   ON transactions (wallet_id, txn_date) WHERE voided_at IS NULL;
CREATE INDEX transactions_category_date_idx ON transactions (category_id, txn_date) WHERE voided_at IS NULL;
CREATE INDEX transactions_group_idx         ON transactions (transfer_group_id) WHERE transfer_group_id IS NOT NULL;
CREATE INDEX transactions_desc_trgm_idx     ON transactions USING gin (to_tsvector('simple', description));

CREATE TABLE transaction_tags (
  transaction_id bigint  NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  tag_id         integer NOT NULL REFERENCES tags(id),
  PRIMARY KEY (transaction_id, tag_id)
);

-- ---------------------------------------------------------------------
-- 7. BUDGETS (ngân sách theo danh mục HOẶC theo nhóm)
-- ---------------------------------------------------------------------
CREATE TABLE budgets (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  year         smallint NOT NULL,
  month        smallint CHECK (month BETWEEN 1 AND 12),  -- NULL = áp dụng mọi tháng
  category_id  smallint REFERENCES categories(id),
  group_id     smallint REFERENCES category_groups(id),
  amount       bigint   NOT NULL CHECK (amount >= 0),
  note         text,
  CONSTRAINT budget_target_exactly_one CHECK ((category_id IS NULL) <> (group_id IS NULL))
);
CREATE UNIQUE INDEX budgets_unique ON budgets
  (year, coalesce(month, 0), coalesce(category_id, 0), coalesce(group_id, 0));

-- ---------------------------------------------------------------------
-- 8. CARD STATEMENT RECONCILIATION (thay "Manual Balance Correction")
-- ---------------------------------------------------------------------
CREATE TABLE card_reconciliations (
  id                     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wallet_id              smallint NOT NULL REFERENCES wallets(id),
  reconciled_on          date     NOT NULL,
  statement_available    bigint   NOT NULL,   -- số khả dụng thật trên app ngân hàng
  computed_outstanding   bigint   NOT NULL,   -- dư nợ app tính trước khi chỉnh
  correction             bigint   NOT NULL,   -- (limit − statement) − computed
  adjustment_txn_id      bigint REFERENCES transactions(id),
  note                   text
);

-- ---------------------------------------------------------------------
-- 9. AUDIT LOG — mọi thay đổi đều được ghi lại
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name  text        NOT NULL,
  row_id      text        NOT NULL,
  action      text        NOT NULL,      -- INSERT / UPDATE / DELETE
  old_data    jsonb,
  new_data    jsonb,
  changed_at  timestamptz NOT NULL DEFAULT now(),
  changed_by  text        NOT NULL DEFAULT current_user
);

CREATE OR REPLACE FUNCTION trg_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log (table_name, row_id, action, old_data, new_data)
  VALUES (TG_TABLE_NAME,
          coalesce((to_jsonb(NEW)->>'id'), (to_jsonb(OLD)->>'id'), '?'),
          TG_OP,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN coalesce(NEW, OLD);
END $$;

CREATE TRIGGER audit_transactions AFTER INSERT OR UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_audit();
CREATE TRIGGER audit_wallets AFTER INSERT OR UPDATE OR DELETE ON wallets
  FOR EACH ROW EXECUTE FUNCTION trg_audit();
CREATE TRIGGER audit_categories AFTER INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW EXECUTE FUNCTION trg_audit();
CREATE TRIGGER audit_budgets AFTER INSERT OR UPDATE OR DELETE ON budgets
  FOR EACH ROW EXECUTE FUNCTION trg_audit();

CREATE OR REPLACE FUNCTION trg_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER touch_transactions BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_touch_updated_at();

-- ---------------------------------------------------------------------
-- 10. INTEGRITY RULES (bảo vệ số tiền)
-- ---------------------------------------------------------------------

-- 10a. Transfer / card payment: các chân trong 1 nhóm phải cộng lại = 0
--      (kiểm tra cuối transaction để có thể insert 2 chân lần lượt)
CREATE OR REPLACE FUNCTION trg_check_transfer_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE g uuid; s bigint; n int;
BEGIN
  g := coalesce(NEW.transfer_group_id, OLD.transfer_group_id);
  IF g IS NULL THEN RETURN NULL; END IF;
  SELECT coalesce(sum(amount), 0), count(*) INTO s, n
    FROM transactions WHERE transfer_group_id = g AND voided_at IS NULL;
  IF n > 0 AND (s <> 0 OR n < 2) THEN
    RAISE EXCEPTION 'Transfer group % is unbalanced: % legs, sum = % VND', g, n, s;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER transfer_balanced
  AFTER INSERT OR UPDATE OR DELETE ON transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION trg_check_transfer_balanced();

-- 10b. Không được ghi vào ví đã lưu trữ; không dùng danh mục đã lưu trữ
CREATE OR REPLACE FUNCTION trg_check_active_refs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM wallets WHERE id = NEW.wallet_id AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Wallet % is archived', NEW.wallet_id;
  END IF;
  IF NEW.category_id IS NOT NULL AND EXISTS
     (SELECT 1 FROM categories WHERE id = NEW.category_id AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Category % is archived', NEW.category_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_active_refs BEFORE INSERT ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_check_active_refs();

-- 10c. Adjustment không được sửa — chỉ được void và tạo cái mới
CREATE OR REPLACE FUNCTION trg_adjustment_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.txn_type = 'adjustment'
     AND (NEW.amount, NEW.wallet_id, NEW.txn_date) IS DISTINCT FROM (OLD.amount, OLD.wallet_id, OLD.txn_date) THEN
    RAISE EXCEPTION 'Adjustments are immutable; void it and create a new one';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER adjustment_immutable BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_adjustment_immutable();

-- 10d. Không xóa cứng giao dịch đã import (dùng void)
CREATE OR REPLACE FUNCTION trg_no_hard_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('finance.allow_hard_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Hard delete is disabled; set voided_at instead';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER no_hard_delete BEFORE DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_no_hard_delete();
