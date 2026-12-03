import 'server-only';
import { rows, sql } from '@/core/db';

export type WalletRow = {
  id: number;
  code: string;
  name: string;
  short_name: string;
  wallet_type: string;
  institution: string | null;
  is_spendable: boolean;
  allow_in_ledger: boolean;
  credit_limit: string | null;
  market_value: string | null;
  market_value_on: string | null;
  color: string | null;
  sort_order: number;
  archived_at: string | null;
  txn_count: string;
  aliases: string[];
};

export function getWallets(opts: { includeArchived?: boolean } = {}) {
  return rows<WalletRow>(sql`
    SELECT w.id, w.code, w.name, w.short_name, w.wallet_type, w.institution, w.is_spendable,
           w.allow_in_ledger, w.credit_limit, w.market_value, w.market_value_on, w.color,
           w.sort_order, w.archived_at,
           (SELECT count(*) FROM transactions t WHERE t.wallet_id = w.id) AS txn_count,
           coalesce((SELECT array_agg(a.alias::text ORDER BY a.alias) FROM wallet_aliases a WHERE a.wallet_id = w.id), '{}') AS aliases
    FROM wallets w
    WHERE ${opts.includeArchived ? sql`true` : sql`w.archived_at IS NULL`}
    ORDER BY w.archived_at NULLS FIRST, w.sort_order, w.id`);
}

export type Option = { id: number; label: string; hint?: string; color?: string | null };

export type WalletOption = Option & { type: string; inLedger: boolean };
export async function getWalletOptions(): Promise<WalletOption[]> {
  const r = await rows<{
    id: number;
    short_name: string;
    name: string;
    wallet_type: string;
    allow_in_ledger: boolean;
    color: string | null;
  }>(sql`
    SELECT id, short_name, name, wallet_type, allow_in_ledger, color FROM wallets
    WHERE archived_at IS NULL ORDER BY sort_order, id`);
  return r.map((w) => ({
    id: w.id,
    label: w.short_name,
    hint: w.name,
    type: w.wallet_type,
    inLedger: w.allow_in_ledger,
    color: w.color,
  }));
}

export type CategoryOption = Option & {
  group: string;
  groupCode: string;
  flow: string;
  defaultType: string;
};
export async function getCategoryOptions(): Promise<CategoryOption[]> {
  const r = await rows<{
    id: number;
    name: string;
    name_vi: string | null;
    group_name: string;
    group_code: string;
    flow: string;
    default_type: string;
    color: string | null;
  }>(sql`
    SELECT c.id, c.name, c.name_vi, g.name AS group_name, g.code AS group_code, g.flow, c.default_type,
           coalesce(g.color, c.color) AS color
    FROM categories c JOIN category_groups g ON g.id = c.group_id
    WHERE c.archived_at IS NULL AND g.archived_at IS NULL
    ORDER BY g.sort_order, c.sort_order, c.name`);
  return r.map((c) => ({
    id: c.id,
    label: c.name,
    hint: c.name_vi ?? undefined,
    group: c.group_name,
    groupCode: c.group_code,
    flow: c.flow,
    defaultType: c.default_type,
    color: c.color,
  }));
}

export type GroupRow = {
  id: number;
  code: string;
  name: string;
  name_vi: string;
  flow: string;
  color: string | null;
  sort_order: number;
  archived_at: string | null;
};
export function getGroups(opts: { includeArchived?: boolean } = {}) {
  return rows<GroupRow>(sql`
    SELECT id, code, name, name_vi, flow, color, sort_order, archived_at FROM category_groups
    WHERE ${opts.includeArchived ? sql`true` : sql`archived_at IS NULL`}
    ORDER BY archived_at NULLS FIRST, sort_order, id`);
}

export type CategoryRow = {
  id: number;
  group_id: number;
  parent_id: number | null;
  code: string;
  name: string;
  name_vi: string | null;
  default_type: string;
  default_nature: string;
  default_behavior: string;
  color: string | null;
  sort_order: number;
  archived_at: string | null;
  txn_count: string;
  budget_count: string;
  sub_count: string;
  aliases: string[];
};
export function getCategories() {
  return rows<CategoryRow>(sql`
    SELECT c.id, c.group_id, c.parent_id, c.code, c.name, c.name_vi, c.default_type, c.default_nature,
           c.default_behavior, c.color, c.sort_order, c.archived_at,
           (SELECT count(*) FROM transactions t WHERE t.category_id = c.id) AS txn_count,
           (SELECT count(*) FROM budgets b WHERE b.category_id = c.id) AS budget_count,
           (SELECT count(*) FROM subscriptions s WHERE s.category_id = c.id) AS sub_count,
           coalesce((SELECT array_agg(a.alias::text ORDER BY a.alias) FROM category_aliases a WHERE a.category_id = c.id), '{}') AS aliases
    FROM categories c
    ORDER BY c.archived_at NULLS FIRST, c.sort_order, c.name`);
}

export type SubscriptionRow = {
  id: number;
  service: string;
  amount: string;
  billing_day: number;
  wallet_id: number | null;
  wallet: string | null;
  category_id: number | null;
  category: string | null;
  account_label: string | null;
  active: boolean;
  paid_this_month: boolean;
  last_paid: string | null;
};
export function getSubscriptions(year: number, month: number) {
  return rows<SubscriptionRow>(sql`
    SELECT s.id, s.service, s.amount, s.billing_day, s.wallet_id, w.short_name AS wallet, s.category_id,
           c.name AS category, s.account_label, s.active,
           EXISTS (SELECT 1 FROM transactions t WHERE t.subscription_id = s.id AND t.voided_at IS NULL
                     AND extract(year FROM t.txn_date) = ${year} AND extract(month FROM t.txn_date) = ${month}) AS paid_this_month,
           (SELECT max(t.txn_date) FROM transactions t WHERE t.subscription_id = s.id AND t.voided_at IS NULL) AS last_paid
    FROM subscriptions s
    LEFT JOIN wallets w ON w.id = s.wallet_id
    LEFT JOIN categories c ON c.id = s.category_id
    ORDER BY s.active DESC, s.billing_day, s.service`);
}

export type OpeningRow = {
  wallet_id: number;
  name: string;
  short_name: string;
  wallet_type: string;
  opening_balance: string | null;
  note: string | null;
};
export function getOpenings(year: number) {
  return rows<OpeningRow>(sql`
    SELECT w.id AS wallet_id, w.name, w.short_name, w.wallet_type, o.opening_balance, o.note
    FROM wallets w
    LEFT JOIN wallet_year_openings o ON o.wallet_id = w.id AND o.year = ${year}
    WHERE w.archived_at IS NULL AND w.wallet_type <> 'credit_card'
    ORDER BY w.sort_order`);
}

export function getLockedYears() {
  return rows<{ year: number; locked_at: string; note: string | null }>(
    sql`SELECT year, locked_at, note FROM locked_years ORDER BY year`,
  );
}

export async function getYearsWithData(): Promise<number[]> {
  const r = await rows<{ year: number }>(sql`
    SELECT DISTINCT extract(year FROM txn_date)::int AS year FROM transactions
    UNION SELECT DISTINCT year FROM wallet_year_openings
    UNION SELECT DISTINCT year FROM budgets
    ORDER BY 1`);
  return r.map((x) => x.year);
}
