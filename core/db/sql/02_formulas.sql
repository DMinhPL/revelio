-- =====================================================================
--  Formula layer — the ONLY place money formulas live (plan §6).
--  Project: Revelio
--  App reads these views/functions; it never re-computes balances.
-- =====================================================================
SET search_path = finance, public;

-- Ngày hiện tại theo giờ Việt Nam
CREATE OR REPLACE FUNCTION today_vn() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date $$;

-- ---------------------------------------------------------------------
-- Enriched transactions: effective nature/behavior, group, month
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_transactions AS
SELECT t.id, t.txn_date,
       extract(year  FROM t.txn_date)::int AS year,
       extract(month FROM t.txn_date)::int AS month,
       t.seq, t.description, t.note, t.amount, t.txn_type,
       t.wallet_id, w.name AS wallet, w.wallet_type,
       t.category_id, c.name AS category, c.name_vi AS category_vi,
       g.id AS group_id, g.name AS category_group, g.name_vi AS category_group_vi,
       coalesce(t.nature,   c.default_nature)   AS nature,
       coalesce(t.behavior, c.default_behavior) AS behavior,
       t.transfer_group_id, t.source, t.import_batch_id
FROM transactions t
JOIN wallets w          ON w.id = t.wallet_id
LEFT JOIN categories c  ON c.id = t.category_id
LEFT JOIN category_groups g ON g.id = c.group_id
WHERE t.voided_at IS NULL;

-- ---------------------------------------------------------------------
-- F1–F3  Wallet balances
--   Current = Opening + Σ(amount > 0) − Σ(−amount, amount < 0)
--           = Opening + Σ amount
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wallet_balances(p_year int, p_as_of date DEFAULT NULL)
RETURNS TABLE (
  wallet_id smallint, code text, name text, wallet_type wallet_type,
  is_spendable boolean, credit_limit bigint,
  opening bigint, money_in bigint, money_out bigint, balance bigint
) LANGUAGE sql STABLE AS $$
  SELECT w.id, w.code, w.name, w.wallet_type, w.is_spendable, w.credit_limit,
         coalesce(o.opening_balance, 0)                                         AS opening,
         coalesce(sum(t.amount)  FILTER (WHERE t.amount > 0), 0)::bigint        AS money_in,
         coalesce(-sum(t.amount) FILTER (WHERE t.amount < 0), 0)::bigint        AS money_out,
         (coalesce(o.opening_balance, 0) + coalesce(sum(t.amount), 0))::bigint  AS balance
  FROM wallets w
  LEFT JOIN wallet_year_openings o ON o.wallet_id = w.id AND o.year = p_year
  LEFT JOIN transactions t
         ON t.wallet_id = w.id AND t.voided_at IS NULL
        AND t.txn_date >= make_date(p_year, 1, 1)
        AND t.txn_date <= coalesce(p_as_of, make_date(p_year, 12, 31))
  WHERE w.archived_at IS NULL
  GROUP BY w.id, o.opening_balance
  ORDER BY w.sort_order
$$;

-- ---------------------------------------------------------------------
-- F4–F9  Credit cards
--   Card balance = Σ amount (negative = debt). Corrections & historical
--   manual payments are 'adjustment' rows on the card.
--   Outstanding = MAX(−balance, 0)
--   Available   = MAX(0, MIN(limit, limit − outstanding))
--   Charges this month = Σ(−amount < 0) this month, excluding adjustments
--   Due soon    = MAX(outstanding − charges this month, 0)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_card_status(p_year int, p_as_of date DEFAULT NULL)
RETURNS TABLE (
  wallet_id smallint, name text, credit_limit bigint,
  outstanding bigint, available bigint,
  charges_this_month bigint, due_soon bigint
) LANGUAGE sql STABLE AS $$
  WITH b AS (
    SELECT * FROM fn_wallet_balances(p_year, p_as_of) WHERE wallet_type = 'credit_card'
  ), m AS (
    SELECT t.wallet_id, coalesce(-sum(t.amount), 0)::bigint AS charges
    FROM transactions t
    WHERE t.voided_at IS NULL AND t.amount < 0 AND t.txn_type <> 'adjustment'
      AND date_trunc('month', t.txn_date) = date_trunc('month', coalesce(p_as_of, today_vn()))
    GROUP BY t.wallet_id
  ), s AS (
    SELECT b.wallet_id, b.name, b.credit_limit,
           greatest(-b.balance, 0)::bigint AS outstanding,
           coalesce(m.charges, 0)          AS charges
    FROM b LEFT JOIN m ON m.wallet_id = b.wallet_id
  )
  SELECT wallet_id, name, credit_limit, outstanding,
         greatest(0, least(credit_limit, credit_limit - outstanding))::bigint,
         charges,
         greatest(outstanding - charges, 0)::bigint
  FROM s
$$;

-- ---------------------------------------------------------------------
-- F11–F15  Consolidated summary
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_summary(p_year int, p_as_of date DEFAULT NULL)
RETURNS TABLE (
  wallets_total bigint, liquid bigint, credit_available bigint,
  spending_power bigint, card_debt bigint, net_worth bigint
) LANGUAGE sql STABLE AS $$
  WITH w AS (SELECT * FROM fn_wallet_balances(p_year, p_as_of) WHERE wallet_type <> 'credit_card'),
       c AS (SELECT * FROM fn_card_status(p_year, p_as_of))
  SELECT (SELECT coalesce(sum(balance), 0) FROM w)::bigint,
         (SELECT coalesce(sum(balance), 0) FROM w WHERE is_spendable)::bigint,
         (SELECT coalesce(sum(available), 0) FROM c)::bigint,
         ((SELECT coalesce(sum(balance), 0) FROM w WHERE is_spendable)
          + (SELECT coalesce(sum(available), 0) FROM c))::bigint,
         (SELECT coalesce(sum(outstanding), 0) FROM c)::bigint,
         ((SELECT coalesce(sum(balance), 0) FROM w)
          - (SELECT coalesce(sum(outstanding), 0) FROM c))::bigint
$$;

-- Tiện dụng cho dashboard: năm hiện tại
CREATE OR REPLACE VIEW v_wallet_balances_now AS
  SELECT * FROM fn_wallet_balances(extract(year FROM today_vn())::int);
CREATE OR REPLACE VIEW v_card_status_now AS
  SELECT * FROM fn_card_status(extract(year FROM today_vn())::int);
CREATE OR REPLACE VIEW v_summary_now AS
  SELECT * FROM fn_summary(extract(year FROM today_vn())::int);

-- ---------------------------------------------------------------------
-- F16–F17  Monthly flows per wallet (sheet definition of "Spent")
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_monthly_wallet_flow AS
SELECT year, month, wallet_id, wallet,
       coalesce(sum(amount)  FILTER (WHERE amount > 0), 0)::bigint AS money_in,
       coalesce(-sum(amount) FILTER (WHERE amount < 0), 0)::bigint AS money_out,  -- F16
       sum(amount)::bigint                                          AS net        -- F17
FROM v_transactions
WHERE txn_type <> 'adjustment'          -- adjustments are not cash flow
GROUP BY year, month, wallet_id, wallet;

-- ---------------------------------------------------------------------
-- F19  Real spending / income (only expense & income types)
--      by group, category, nature (loại hình), behavior
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_monthly_category AS
SELECT year, month, txn_type, group_id, category_group, category_group_vi,
       category_id, category, category_vi, nature, behavior,
       count(*)                     AS txn_count,
       (-sum(amount))::bigint       AS spent,     -- dương = đã chi (hoàn tiền làm giảm)
       sum(amount)::bigint          AS signed_total
FROM v_transactions
WHERE txn_type IN ('expense', 'income')
GROUP BY year, month, txn_type, group_id, category_group, category_group_vi,
         category_id, category, category_vi, nature, behavior;

CREATE OR REPLACE VIEW v_monthly_overview AS
SELECT year, month,
       coalesce(sum(amount)  FILTER (WHERE txn_type = 'income'), 0)::bigint  AS income,
       coalesce(-sum(amount) FILTER (WHERE txn_type = 'expense'), 0)::bigint AS spending,
       coalesce(sum(amount)  FILTER (WHERE txn_type IN ('income','expense')), 0)::bigint AS net,
       coalesce(-sum(amount) FILTER (WHERE amount < 0 AND txn_type <> 'adjustment'), 0)::bigint AS sheet_spent  -- F16 total
FROM v_transactions
GROUP BY year, month;

-- Daily (cho calendar heatmap / daily chart)
CREATE OR REPLACE VIEW v_daily_spending AS
SELECT txn_date,
       coalesce(-sum(amount) FILTER (WHERE txn_type = 'expense'), 0)::bigint AS spending,
       coalesce(sum(amount)  FILTER (WHERE txn_type = 'income'), 0)::bigint  AS income,
       count(*) AS txn_count
FROM v_transactions
GROUP BY txn_date;

-- ---------------------------------------------------------------------
-- Budget vs actual (category-level and group-level budgets)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_budget_vs_actual(p_year int, p_month int)
RETURNS TABLE (target text, target_name text, budget bigint, actual bigint,
               remaining bigint, used_pct numeric)
LANGUAGE sql STABLE AS $$
  WITH b AS (
    SELECT DISTINCT ON (coalesce(category_id, 0), coalesce(group_id, 0))
           category_id, group_id, amount
    FROM budgets
    WHERE year = p_year AND (month = p_month OR month IS NULL)
    ORDER BY coalesce(category_id, 0), coalesce(group_id, 0), month NULLS LAST
  ), a AS (
    SELECT category_id, group_id, sum(spent) AS spent
    FROM v_monthly_category
    WHERE year = p_year AND month = p_month AND txn_type = 'expense'
    GROUP BY category_id, group_id
  )
  SELECT x.target, x.target_name, x.budget, x.actual,
         (x.budget - x.actual)::bigint,
         CASE WHEN x.budget = 0 THEN NULL ELSE round(x.actual * 100.0 / x.budget, 1) END
  FROM (
    SELECT CASE WHEN b.category_id IS NOT NULL THEN 'category' ELSE 'group' END AS target,
           coalesce(c.name, g.name) AS target_name,
           b.amount AS budget,
           coalesce(CASE WHEN b.category_id IS NOT NULL
                         THEN (SELECT sum(spent) FROM a WHERE a.category_id = b.category_id)
                         ELSE (SELECT sum(spent) FROM a WHERE a.group_id = b.group_id) END, 0)::bigint AS actual
    FROM b
    LEFT JOIN categories c ON c.id = b.category_id
    LEFT JOIN category_groups g ON g.id = b.group_id
  ) x
$$;

CREATE OR REPLACE VIEW v_budget_vs_actual_now AS
SELECT * FROM fn_budget_vs_actual(extract(year FROM today_vn())::int, extract(month FROM today_vn())::int);

-- ---------------------------------------------------------------------
-- Year rollover: closing balance of year Y -> opening of Y+1
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_rollover_year(p_year int) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  INSERT INTO wallet_year_openings (wallet_id, year, opening_balance, note)
  SELECT wallet_id, p_year + 1, balance, format('Closing balance %s', p_year)
  FROM fn_wallet_balances(p_year)
  WHERE wallet_type <> 'credit_card'           -- card debt carries via transactions balance
  ON CONFLICT (wallet_id, year) DO UPDATE SET opening_balance = EXCLUDED.opening_balance,
                                              note = EXCLUDED.note;
  GET DIAGNOSTICS n = ROW_COUNT;
  -- Card: carry debt as an opening adjustment row on 1 Jan
  INSERT INTO transactions (txn_date, description, note, wallet_id, amount, txn_type, source)
  SELECT make_date(p_year + 1, 1, 1), 'Opening debt', format('Carried from %s', p_year),
         wallet_id, -outstanding, 'adjustment', 'system'
  FROM fn_card_status(p_year, make_date(p_year, 12, 31))
  WHERE outstanding > 0;
  RETURN n;
END $$;

-- Pin search_path so functions work from any client session
ALTER FUNCTION today_vn()                        SET search_path = finance, public;
ALTER FUNCTION fn_wallet_balances(int, date)     SET search_path = finance, public;
ALTER FUNCTION fn_card_status(int, date)         SET search_path = finance, public;
ALTER FUNCTION fn_summary(int, date)             SET search_path = finance, public;
ALTER FUNCTION fn_budget_vs_actual(int, int)     SET search_path = finance, public;
ALTER FUNCTION fn_rollover_year(int)             SET search_path = finance, public;
