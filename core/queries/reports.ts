import 'server-only';
import { rows, sql } from '@/core/db';

export type MonthOverview = {
  month: number;
  income: string;
  spending: string;
  net: string;
  sheet_spent: string;
};

/** Income / real spending / net / sheet-style spent for each of the 12 months. */
export function getMonthlyOverview(year: number) {
  return rows<MonthOverview>(sql`
    SELECT m AS month,
           coalesce(o.income, 0) AS income, coalesce(o.spending, 0) AS spending,
           coalesce(o.net, 0) AS net, coalesce(o.sheet_spent, 0) AS sheet_spent
    FROM generate_series(1, 12) m
    LEFT JOIN v_monthly_overview o ON o.year = ${year} AND o.month = m
    ORDER BY m`);
}

export type WalletFlow = {
  month: number;
  wallet_id: number;
  wallet: string;
  money_in: string;
  money_out: string;
  net: string;
};
export function getMonthlyWalletFlow(year: number) {
  return rows<WalletFlow>(sql`
    SELECT f.month, f.wallet_id, w.short_name AS wallet, f.money_in, f.money_out, f.net
    FROM v_monthly_wallet_flow f JOIN wallets w ON w.id = f.wallet_id
    WHERE f.year = ${year}
    ORDER BY w.sort_order, f.month`);
}

export type GroupSpend = {
  group_id: number;
  code: string;
  name: string;
  name_vi: string;
  color: string | null;
  spent: string;
  txn_count: string;
};
/** Real spending per group (expense type only) for a month, or the whole year when month is null. */
export function getGroupSpending(year: number, month: number | null) {
  return rows<GroupSpend>(sql`
    SELECT g.id AS group_id, g.code, g.name, g.name_vi, g.color,
           coalesce(sum(v.spent), 0) AS spent, coalesce(sum(v.txn_count), 0) AS txn_count
    FROM v_monthly_category v JOIN category_groups g ON g.id = v.group_id
    WHERE v.year = ${year} AND v.txn_type = 'expense' AND (${month}::int IS NULL OR v.month = ${month}::int)
    GROUP BY g.id
    HAVING coalesce(sum(v.spent), 0) <> 0
    ORDER BY spent DESC`);
}

export type NatureSpend = { nature: string; spent: string };
export function getNatureSpending(year: number, month: number | null) {
  return rows<NatureSpend>(sql`
    SELECT nature::text, coalesce(sum(spent), 0) AS spent
    FROM v_monthly_category
    WHERE year = ${year} AND txn_type = 'expense' AND (${month}::int IS NULL OR month = ${month}::int)
    GROUP BY nature ORDER BY spent DESC`);
}

export type DaySpend = { txn_date: string; spending: string; income: string; txn_count: string };
export function getDailySpending(from: string, to: string) {
  return rows<DaySpend>(sql`
    SELECT d::date::text AS txn_date, coalesce(v.spending, 0) AS spending, coalesce(v.income, 0) AS income,
           coalesce(v.txn_count, 0) AS txn_count
    FROM generate_series(${from}::date, ${to}::date, interval '1 day') d
    LEFT JOIN v_daily_spending v ON v.txn_date = d::date
    ORDER BY d`);
}

export type MatrixCell = {
  group_id: number;
  group_name: string;
  group_color: string | null;
  category_id: number;
  category: string;
  month: number;
  spent: string;
};
/** Group → category × month, real spending only (plan: Group summary). */
export function getGroupMatrix(year: number) {
  return rows<MatrixCell>(sql`
    SELECT v.group_id, g.name AS group_name, g.color AS group_color, v.category_id, v.category, v.month,
           sum(v.spent) AS spent
    FROM v_monthly_category v JOIN category_groups g ON g.id = v.group_id
    WHERE v.year = ${year} AND v.txn_type = 'expense'
    GROUP BY v.group_id, g.name, g.color, g.sort_order, v.category_id, v.category, v.month
    ORDER BY g.sort_order, v.category, v.month`);
}

export type IncomeCell = { key_id: number; label: string; month: number; amount: string };
/** Income per wallet (where the money landed) × month. */
export function getIncomeByWallet(year: number) {
  return rows<IncomeCell>(sql`
    SELECT t.wallet_id AS key_id, max(t.wallet) AS label, t.month, sum(t.amount) AS amount
    FROM v_transactions t WHERE t.year = ${year} AND t.txn_type = 'income'
    GROUP BY t.wallet_id, t.month ORDER BY t.wallet_id, t.month`);
}

export function getIncomeByCategory(year: number) {
  return rows<IncomeCell>(sql`
    SELECT t.category_id AS key_id, max(t.category) AS label, t.month, sum(t.amount) AS amount
    FROM v_transactions t WHERE t.year = ${year} AND t.txn_type = 'income'
    GROUP BY t.category_id, t.month ORDER BY t.category_id, t.month`);
}

export type CardMonth = {
  wallet_id: number;
  wallet: string;
  month: number;
  charges: string;
  payments: string;
};
/** Credit Card Tracker: new charges (F4) and payments (F5) per card per month. */
export function getCardTracker(year: number) {
  return rows<CardMonth>(sql`
    SELECT w.id AS wallet_id, w.short_name AS wallet, m AS month,
           coalesce(-sum(t.amount) FILTER (WHERE t.amount < 0 AND t.txn_type <> 'adjustment'), 0) AS charges,
           coalesce(sum(t.amount) FILTER (WHERE t.amount > 0), 0) AS payments
    FROM wallets w
    CROSS JOIN generate_series(1, 12) m
    LEFT JOIN transactions t ON t.wallet_id = w.id AND t.voided_at IS NULL
         AND extract(year FROM t.txn_date) = ${year} AND extract(month FROM t.txn_date) = m
    WHERE w.wallet_type = 'credit_card' AND w.archived_at IS NULL
    GROUP BY w.id, w.short_name, w.sort_order, m
    ORDER BY w.sort_order, m`);
}

export type TopExpense = {
  id: number;
  txn_date: string;
  description: string;
  category: string | null;
  wallet: string;
  amount: string;
};
export function getTopExpenses(year: number, month: number | null, limit = 10) {
  return rows<TopExpense>(sql`
    SELECT id, txn_date, description, category, wallet, amount
    FROM v_transactions
    WHERE year = ${year} AND txn_type = 'expense' AND amount < 0 AND (${month}::int IS NULL OR month = ${month}::int)
    ORDER BY amount ASC LIMIT ${limit}`);
}

export type WalletMonthSpend = {
  wallet_id: number;
  wallet: string;
  spent: string;
  real_spent: string;
};
/** Monthly summary "by payment method": sheet-style spent (all outflow) and real spending. */
export function getSpendingByWallet(year: number, month: number) {
  return rows<WalletMonthSpend>(sql`
    SELECT w.id AS wallet_id, w.short_name AS wallet,
           coalesce(-sum(t.amount) FILTER (WHERE t.amount < 0 AND t.txn_type <> 'adjustment'), 0) AS spent,
           coalesce(-sum(t.amount) FILTER (WHERE t.txn_type = 'expense'), 0) AS real_spent
    FROM wallets w
    LEFT JOIN transactions t ON t.wallet_id = w.id AND t.voided_at IS NULL
         AND extract(year FROM t.txn_date) = ${year} AND extract(month FROM t.txn_date) = ${month}
    WHERE w.archived_at IS NULL
    GROUP BY w.id ORDER BY w.sort_order`);
}

/** Category suggestion step 1 (plan §11): most-used category for similar descriptions. */
export async function suggestCategoryFromHistory(description: string): Promise<number | null> {
  const words = description
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 4);
  if (!words.length) return null;
  const exact = await rows<{ category_id: number }>(sql`
    SELECT category_id FROM transactions
    WHERE voided_at IS NULL AND category_id IS NOT NULL AND lower(description) = ${description.toLowerCase().trim()}
    GROUP BY category_id ORDER BY count(*) DESC LIMIT 1`);
  if (exact[0]) return exact[0].category_id;
  const likeAny = sql.join(
    words.map((w) => sql`lower(description) LIKE ${`%${w}%`}`),
    sql` OR `,
  );
  const fuzzy = await rows<{ category_id: number }>(sql`
    SELECT category_id FROM transactions
    WHERE voided_at IS NULL AND category_id IS NOT NULL AND txn_type IN ('expense', 'income') AND (${likeAny})
    GROUP BY category_id ORDER BY count(*) DESC LIMIT 1`);
  return fuzzy[0]?.category_id ?? null;
}
