-- =====================================================================
--  Parity check — run after every import (and in CI).
--  Project: Revelio
--  Fails loudly if any balance differs from the approved golden value.
--  Golden values = 2026 sheet values + approved fixes:
--    * 1 Nov rows counted   (Cash −700,000, Sacombank −244,000)
--    * 'cas' row → Cash      (Cash −8,000)
-- =====================================================================
SET search_path = finance, public;

DO $$
DECLARE r record; bad int := 0;
BEGIN
  FOR r IN
    WITH expected(item, value) AS (VALUES
      ('wallet:cash',          1787000::bigint),
      ('wallet:vcb',           7010963),
      ('wallet:vcb_saving',   28500000),
      ('wallet:scb',           8214017),
      ('wallet:momo',           283156),
      ('wallet:momo_saving',   9905624),
      ('wallet:fund_cert',    75354484),
      ('card_out:cc_scb',      7081766),
      ('card_avail:cc_scb',   32918234),
      ('card_out:cc_vib',            0),
      ('card_avail:cc_vib',   40000000),
      ('summary:liquid',      17295136),
      ('summary:spending_power', 90213370),
      ('summary:card_debt',    7081766),
      ('summary:net_worth', 123973478)
    ), actual AS (
      SELECT 'wallet:' || code, balance FROM fn_wallet_balances(2026) WHERE wallet_type <> 'credit_card'
      UNION ALL SELECT 'card_out:'   || w.code, c.outstanding FROM fn_card_status(2026) c JOIN wallets w ON w.id = c.wallet_id
      UNION ALL SELECT 'card_avail:' || w.code, c.available   FROM fn_card_status(2026) c JOIN wallets w ON w.id = c.wallet_id
      UNION ALL SELECT 'summary:liquid',         liquid         FROM fn_summary(2026)
      UNION ALL SELECT 'summary:spending_power', spending_power FROM fn_summary(2026)
      UNION ALL SELECT 'summary:card_debt',      card_debt      FROM fn_summary(2026)
      UNION ALL SELECT 'summary:net_worth',      net_worth      FROM fn_summary(2026)
    )
    SELECT e.item, e.value AS expected, a.balance AS actual
    FROM expected e LEFT JOIN actual a(item, balance) ON a.item = e.item
  LOOP
    IF r.actual IS DISTINCT FROM r.expected THEN
      bad := bad + 1;
      RAISE WARNING 'MISMATCH % expected % got % (diff %)', r.item, r.expected, r.actual, r.actual - r.expected;
    ELSE
      RAISE NOTICE 'OK %: %', r.item, to_char(r.actual, 'FM999G999G999G990');
    END IF;
  END LOOP;

  -- Invariant: every transfer / card-payment group sums to zero
  IF EXISTS (SELECT 1 FROM transactions WHERE transfer_group_id IS NOT NULL AND voided_at IS NULL
             GROUP BY transfer_group_id HAVING sum(amount) <> 0 OR count(*) < 2) THEN
    bad := bad + 1; RAISE WARNING 'Unbalanced transfer group found';
  END IF;

  IF bad > 0 THEN RAISE EXCEPTION 'Parity check FAILED: % problem(s)', bad; END IF;
  RAISE NOTICE 'Parity check PASSED';
END $$;
