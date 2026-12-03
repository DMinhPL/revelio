import 'server-only';
import { one, rows, sql } from '@/core/db';
import { toPaged, type PageRequest, type Paged } from '@/core/domain/pagination';

export type Summary = {
  wallets_total: string;
  liquid: string;
  credit_available: string;
  spending_power: string;
  card_debt: string;
  net_worth: string;
};

/** F11–F15 */
export async function getSummary(year: number, asOf?: string): Promise<Summary> {
  const r = await one<Summary>(sql`SELECT * FROM fn_summary(${year}, ${asOf ?? null}::date)`);
  return (
    r ?? {
      wallets_total: '0',
      liquid: '0',
      credit_available: '0',
      spending_power: '0',
      card_debt: '0',
      net_worth: '0',
    }
  );
}

export type WalletBalance = {
  wallet_id: number;
  code: string;
  name: string;
  wallet_type: string;
  is_spendable: boolean;
  credit_limit: string | null;
  opening: string;
  money_in: string;
  money_out: string;
  balance: string;
  short_name: string;
  market_value: string | null;
  market_value_on: string | null;
  color: string | null;
};

/** F1–F3 */
export function getWalletBalances(year: number, asOf?: string) {
  return rows<WalletBalance>(sql`
    SELECT b.*, w.short_name, w.market_value, w.market_value_on, w.color
    FROM fn_wallet_balances(${year}, ${asOf ?? null}::date) b
    JOIN wallets w ON w.id = b.wallet_id`);
}

export type CardStatus = {
  wallet_id: number;
  name: string;
  short_name: string;
  credit_limit: string;
  outstanding: string;
  available: string;
  charges_this_month: string;
  due_soon: string;
  last_reconciled: string | null;
};

/** F4–F9 */
export function getCardStatus(year: number, asOf?: string) {
  return rows<CardStatus>(sql`
    SELECT c.*, w.short_name,
           (SELECT max(reconciled_on) FROM card_reconciliations r WHERE r.wallet_id = c.wallet_id) AS last_reconciled
    FROM fn_card_status(${year}, ${asOf ?? null}::date) c
    JOIN wallets w ON w.id = c.wallet_id
    ORDER BY w.sort_order`);
}

export type Checklist = {
  income: boolean;
  card_paid: boolean;
  fund: boolean;
  expense_days: number;
  logged_today: boolean;
  has_data: boolean;
};

/** Dashboard "monthly routine" (How to Use → Ongoing routine): each item ticks itself. */
export async function getMonthlyChecklist(
  year: number,
  month: number,
  today: string,
): Promise<Checklist> {
  const r = await one<Checklist>(sql`
    WITH m AS (
      SELECT t.*, w.wallet_type FROM transactions t JOIN wallets w ON w.id = t.wallet_id
      WHERE t.voided_at IS NULL AND extract(year FROM t.txn_date) = ${year} AND extract(month FROM t.txn_date) = ${month})
    SELECT EXISTS (SELECT 1 FROM m WHERE txn_type = 'income') AS income,
           EXISTS (SELECT 1 FROM m WHERE txn_type = 'card_payment') AS card_paid,
           EXISTS (SELECT 1 FROM m WHERE wallet_type = 'investment' AND amount > 0) AS fund,
           (SELECT count(DISTINCT txn_date) FROM m WHERE txn_type = 'expense')::int AS expense_days,
           EXISTS (SELECT 1 FROM m WHERE txn_type = 'expense' AND txn_date = ${today}::date) AS logged_today,
           (EXISTS (SELECT 1 FROM transactions) OR EXISTS (SELECT 1 FROM wallet_year_openings)) AS has_data`);
  return r!;
}

/** Avatar badge: over-budget targets this month + cards with payment due + import batches waiting in preview. */
export async function getWarningCount(): Promise<number> {
  const r = await one<{ n: string }>(sql`
    SELECT (
      (SELECT count(*) FROM fn_budget_vs_actual(extract(year FROM today_vn())::int, extract(month FROM today_vn())::int)
        WHERE budget > 0 AND actual > budget)
    + (SELECT count(*) FROM v_card_status_now WHERE due_soon > 0)
    + (SELECT count(*) FROM import_batches WHERE status = 'preview' AND uploaded_at > now() - interval '7 days')
    )::int AS n`);
  return Number(r?.n ?? 0);
}

export type Reconciliation = {
  id: number;
  wallet: string;
  reconciled_on: string;
  statement_available: string;
  computed_outstanding: string;
  correction: string;
  adjustment_txn_id: number | null;
  note: string | null;
};
export function getReconciliations() {
  return rows<Reconciliation>(sql`
    SELECT r.id, w.short_name AS wallet, r.reconciled_on, r.statement_available, r.computed_outstanding,
           r.correction, r.adjustment_txn_id, r.note
    FROM card_reconciliations r JOIN wallets w ON w.id = r.wallet_id
    ORDER BY r.reconciled_on DESC, r.id DESC`);
}

export async function getReconciliationsPage(page: PageRequest): Promise<Paged<Reconciliation>> {
  const result = await rows<Reconciliation & { total_count: string }>(sql`
    SELECT r.id, w.short_name AS wallet, r.reconciled_on, r.statement_available, r.computed_outstanding,
           r.correction, r.adjustment_txn_id, r.note, count(*) OVER () AS total_count
    FROM card_reconciliations r JOIN wallets w ON w.id = r.wallet_id
    ORDER BY r.reconciled_on DESC, r.id DESC
    LIMIT ${page.pageSize} OFFSET ${page.offset}`);
  return toPaged(
    result.map(({ total_count, ...row }) => {
      void total_count;
      return row;
    }),
    Number(result[0]?.total_count ?? 0),
    page,
  );
}
