-- =====================================================================
--  Manage rules — add / edit / remove without silently changing money
--  (plan §5.3, §8.3). Re-runnable: every object is CREATE OR REPLACE /
--  IF NOT EXISTS.
-- =====================================================================
SET search_path = finance, public;

-- ---------------------------------------------------------------------
-- Closed years are read-only
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS locked_years (
  year       smallint PRIMARY KEY CHECK (year BETWEEN 2000 AND 2100),
  locked_at  timestamptz NOT NULL DEFAULT now(),
  note       text
);

CREATE OR REPLACE FUNCTION trg_check_locked_year() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE')
     AND EXISTS (SELECT 1 FROM locked_years WHERE year = extract(year FROM OLD.txn_date)) THEN
    RAISE EXCEPTION 'Year % is locked; unlock it in Year setup first', extract(year FROM OLD.txn_date)::int;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE')
     AND EXISTS (SELECT 1 FROM locked_years WHERE year = extract(year FROM NEW.txn_date)) THEN
    RAISE EXCEPTION 'Year % is locked; unlock it in Year setup first', extract(year FROM NEW.txn_date)::int;
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS check_locked_year ON transactions;
CREATE TRIGGER check_locked_year BEFORE INSERT OR UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION trg_check_locked_year();

CREATE OR REPLACE FUNCTION trg_check_locked_opening() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM locked_years WHERE year = coalesce(NEW.year, OLD.year)) THEN
    RAISE EXCEPTION 'Year % is locked; opening balances cannot change', coalesce(NEW.year, OLD.year);
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS check_locked_opening ON wallet_year_openings;
CREATE TRIGGER check_locked_opening BEFORE INSERT OR UPDATE OR DELETE ON wallet_year_openings
  FOR EACH ROW EXECUTE FUNCTION trg_check_locked_opening();

-- ---------------------------------------------------------------------
-- A wallet can't be archived while it holds money (current year balance)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wallet_current_balance(p_wallet smallint) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT (coalesce((SELECT opening_balance FROM wallet_year_openings
                     WHERE wallet_id = p_wallet AND year = extract(year FROM today_vn())), 0)
        + coalesce((SELECT sum(amount) FROM transactions
                     WHERE wallet_id = p_wallet AND voided_at IS NULL
                       AND extract(year FROM txn_date) = extract(year FROM today_vn())), 0))::bigint
$$;

CREATE OR REPLACE FUNCTION trg_wallet_archive_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b bigint;
BEGIN
  IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    b := fn_wallet_current_balance(OLD.id);
    IF b <> 0 THEN
      RAISE EXCEPTION '% still holds % VND: move the balance first', OLD.name, to_char(b, 'FM999G999G999G990');
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS wallet_archive_guard ON wallets;
CREATE TRIGGER wallet_archive_guard BEFORE UPDATE OF archived_at ON wallets
  FOR EACH ROW EXECUTE FUNCTION trg_wallet_archive_guard();

-- ---------------------------------------------------------------------
-- A group can't be archived while it has active categories
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trg_group_archive_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    SELECT count(*) INTO n FROM categories WHERE group_id = OLD.id AND archived_at IS NULL;
    IF n > 0 THEN
      RAISE EXCEPTION 'Group % still has % active categories: move or archive them first', OLD.name, n;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS group_archive_guard ON category_groups;
CREATE TRIGGER group_archive_guard BEFORE UPDATE OF archived_at ON category_groups
  FOR EACH ROW EXECUTE FUNCTION trg_group_archive_guard();

-- ---------------------------------------------------------------------
-- Hard delete only when unused
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_delete_wallet(p_id smallint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE w_name text; n int;
BEGIN
  SELECT name INTO w_name FROM wallets WHERE id = p_id;
  IF w_name IS NULL THEN RAISE EXCEPTION 'Wallet % not found', p_id; END IF;
  SELECT count(*) INTO n FROM transactions WHERE wallet_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% has % transactions: archive it instead', w_name, n; END IF;
  SELECT count(*) INTO n FROM wallet_year_openings WHERE wallet_id = p_id AND opening_balance <> 0;
  IF n > 0 THEN RAISE EXCEPTION '% has opening balances: archive it instead', w_name; END IF;
  SELECT count(*) INTO n FROM subscriptions WHERE wallet_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% is used by % subscriptions', w_name, n; END IF;
  DELETE FROM wallet_year_openings WHERE wallet_id = p_id;
  DELETE FROM wallet_aliases WHERE wallet_id = p_id;
  DELETE FROM wallets WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION fn_delete_category(p_id smallint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE c_name text; n int;
BEGIN
  SELECT name INTO c_name FROM categories WHERE id = p_id;
  IF c_name IS NULL THEN RAISE EXCEPTION 'Category % not found', p_id; END IF;
  SELECT count(*) INTO n FROM transactions WHERE category_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% has % transactions: merge or archive it instead', c_name, n; END IF;
  SELECT count(*) INTO n FROM budgets WHERE category_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% has % budgets: remove them first', c_name, n; END IF;
  SELECT count(*) INTO n FROM subscriptions WHERE category_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% is used by % subscriptions', c_name, n; END IF;
  SELECT count(*) INTO n FROM categories WHERE parent_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION '% has % sub-categories', c_name, n; END IF;
  DELETE FROM category_aliases WHERE category_id = p_id;
  DELETE FROM categories WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION fn_delete_group(p_id smallint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE g_name text; n int;
BEGIN
  SELECT name INTO g_name FROM category_groups WHERE id = p_id;
  IF g_name IS NULL THEN RAISE EXCEPTION 'Group % not found', p_id; END IF;
  SELECT count(*) INTO n FROM categories WHERE group_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION 'Group % has % categories: move or merge them first', g_name, n; END IF;
  SELECT count(*) INTO n FROM budgets WHERE group_id = p_id;
  IF n > 0 THEN RAISE EXCEPTION 'Group % has % budgets: remove them first', g_name, n; END IF;
  DELETE FROM category_groups WHERE id = p_id;
END $$;

-- ---------------------------------------------------------------------
-- Merge category A into B: moves transactions, budgets, subscriptions,
-- children and aliases; A's name becomes an alias of B (import keeps
-- mapping). Returns the number of transactions moved.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_merge_categories(p_from smallint, p_into smallint) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int; from_name text; from_code text;
BEGIN
  IF p_from = p_into THEN RAISE EXCEPTION 'Cannot merge a category into itself'; END IF;
  SELECT name, code INTO from_name, from_code FROM categories WHERE id = p_from;
  IF from_name IS NULL THEN RAISE EXCEPTION 'Category % not found', p_from; END IF;
  IF NOT EXISTS (SELECT 1 FROM categories WHERE id = p_into AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'Target category % not found or archived', p_into;
  END IF;

  UPDATE transactions SET category_id = p_into WHERE category_id = p_from;
  GET DIAGNOSTICS n = ROW_COUNT;

  -- budgets: add into an existing budget of the same period, else re-point
  UPDATE budgets t SET amount = t.amount + f.amount
    FROM budgets f
   WHERE f.category_id = p_from AND t.category_id = p_into
     AND t.year = f.year AND coalesce(t.month, 0) = coalesce(f.month, 0);
  DELETE FROM budgets f
   WHERE f.category_id = p_from
     AND EXISTS (SELECT 1 FROM budgets t WHERE t.category_id = p_into
                  AND t.year = f.year AND coalesce(t.month, 0) = coalesce(f.month, 0));
  UPDATE budgets SET category_id = p_into WHERE category_id = p_from;

  UPDATE subscriptions SET category_id = p_into WHERE category_id = p_from;
  UPDATE categories SET parent_id = p_into WHERE parent_id = p_from;
  UPDATE category_aliases SET category_id = p_into WHERE category_id = p_from;

  DELETE FROM categories WHERE id = p_from;

  INSERT INTO category_aliases (alias, category_id) VALUES (from_name, p_into)
    ON CONFLICT (alias) DO UPDATE SET category_id = EXCLUDED.category_id;
  RETURN n;
END $$;

ALTER FUNCTION fn_wallet_current_balance(smallint)   SET search_path = finance, public;
ALTER FUNCTION fn_delete_wallet(smallint)            SET search_path = finance, public;
ALTER FUNCTION fn_delete_category(smallint)          SET search_path = finance, public;
ALTER FUNCTION fn_delete_group(smallint)             SET search_path = finance, public;
ALTER FUNCTION fn_merge_categories(smallint, smallint) SET search_path = finance, public;
