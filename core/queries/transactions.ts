import 'server-only';
import { one, rows, sql, type Sql } from '@/core/db';
import { toPaged, type PageRequest, type Paged } from '@/core/domain/pagination';

export type LedgerRow = {
  id: number;
  txn_date: string;
  seq: number;
  description: string;
  note: string | null;
  amount: string;
  txn_type: string;
  wallet_id: number;
  wallet: string;
  wallet_type: string;
  category_id: number | null;
  category: string | null;
  category_color: string | null;
  group_code: string | null;
  group_color: string | null;
  transfer_group_id: string | null;
  source: string;
  voided_at: string | null;
  void_reason: string | null;
  nature: string | null;
};

export type LedgerFilter = {
  from: string;
  to: string;
  walletIds?: number[];
  categoryIds?: number[];
  types?: string[];
  q?: string;
  showVoided?: boolean;
  limit?: number;
};

function whereClause(f: LedgerFilter): Sql {
  const parts: Sql[] = [sql`t.txn_date BETWEEN ${f.from}::date AND ${f.to}::date`];
  if (!f.showVoided) parts.push(sql`t.voided_at IS NULL`);
  if (f.walletIds?.length) parts.push(sql`t.wallet_id = ANY(${f.walletIds}::smallint[])`);
  if (f.categoryIds?.length) parts.push(sql`t.category_id = ANY(${f.categoryIds}::smallint[])`);
  if (f.types?.length) parts.push(sql`t.txn_type::text = ANY(${f.types}::text[])`);
  if (f.q) {
    const like = `%${f.q}%`;
    parts.push(sql`(t.description ILIKE ${like} OR coalesce(t.note, '') ILIKE ${like})`);
  }
  return sql.join(parts, sql` AND `);
}

const SELECT_LEDGER = sql`
  SELECT t.id, t.txn_date, t.seq, t.description, t.note, t.amount, t.txn_type, t.wallet_id,
         w.short_name AS wallet, w.wallet_type, t.category_id, c.name AS category, c.color AS category_color,
         g.code AS group_code, g.color AS group_color, t.transfer_group_id, t.source, t.voided_at, t.void_reason,
         coalesce(t.nature, c.default_nature) AS nature
  FROM transactions t
  JOIN wallets w ON w.id = t.wallet_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN category_groups g ON g.id = c.group_id`;

export function getLedger(f: LedgerFilter) {
  return rows<LedgerRow>(sql`
    ${SELECT_LEDGER}
    WHERE ${whereClause(f)}
    ORDER BY t.txn_date DESC, t.seq, t.id
    LIMIT ${f.limit ?? 5000}`);
}

type Counted<T> = T & { total_count: string };

/** Additive paged variant: keep getLedger stable for its existing callers. */
export async function getLedgerPage(
  f: Omit<LedgerFilter, 'limit'>,
  page: PageRequest,
): Promise<Paged<LedgerRow>> {
  const result = await rows<Counted<LedgerRow>>(sql`
    SELECT ledger.*, count(*) OVER () AS total_count FROM (
      ${SELECT_LEDGER}
      WHERE ${whereClause(f)}
      ORDER BY t.txn_date DESC, t.seq, t.id
    ) ledger
    LIMIT ${page.pageSize} OFFSET ${page.offset}`);
  const total = Number(result[0]?.total_count ?? 0);
  return toPaged(
    result.map(({ total_count, ...row }) => {
      void total_count;
      return row;
    }),
    total,
    page,
  );
}

export function getRecentTransactions(limit = 8) {
  return rows<LedgerRow>(sql`
    ${SELECT_LEDGER}
    WHERE t.voided_at IS NULL AND t.txn_type <> 'adjustment'
    ORDER BY t.txn_date DESC, t.created_at DESC, t.id DESC
    LIMIT ${limit}`);
}

export function getTransaction(id: number) {
  return one<LedgerRow>(sql`
    ${SELECT_LEDGER}
    WHERE t.id = ${id}`);
}

export type AuditRow = {
  id: number;
  action: string;
  changed_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};
export function getAuditHistory(table: string, rowId: number | string) {
  return rows<AuditRow>(sql`
    SELECT id, action, changed_at, old_data, new_data FROM audit_log
    WHERE table_name = ${table} AND row_id = ${String(rowId)}
    ORDER BY changed_at DESC, id DESC LIMIT 50`);
}

export type TransferRow = {
  group_id: string;
  txn_date: string;
  description: string;
  amount: string;
  txn_type: string;
  from_wallet: string | null;
  to_wallet: string | null;
  legs: number;
  voided: boolean;
  category: string | null;
  leg_id: number; // any leg: void/restore act on the whole group
};
export function getTransfers(year: number) {
  return rows<TransferRow>(sql`
    SELECT t.transfer_group_id AS group_id, min(t.txn_date) AS txn_date,
           max(t.description) AS description,
           max(abs(t.amount)) AS amount, min(t.txn_type::text) AS txn_type,
           max(w.short_name) FILTER (WHERE t.amount < 0) AS from_wallet,
           max(w.short_name) FILTER (WHERE t.amount > 0) AS to_wallet,
           count(*)::int AS legs, bool_and(t.voided_at IS NOT NULL) AS voided,
           max(c.name) AS category, min(t.id)::int AS leg_id
    FROM transactions t
    JOIN wallets w ON w.id = t.wallet_id
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.transfer_group_id IS NOT NULL AND extract(year FROM t.txn_date) = ${year}
    GROUP BY t.transfer_group_id
    ORDER BY min(t.txn_date) DESC`);
}

export async function getTransfersPage(
  year: number,
  page: PageRequest,
): Promise<Paged<TransferRow>> {
  const result = await rows<Counted<TransferRow>>(sql`
    SELECT *, count(*) OVER () AS total_count FROM (
      SELECT t.transfer_group_id AS group_id, min(t.txn_date) AS txn_date,
             max(t.description) AS description, max(abs(t.amount)) AS amount, min(t.txn_type::text) AS txn_type,
             max(w.short_name) FILTER (WHERE t.amount < 0) AS from_wallet, max(w.short_name) FILTER (WHERE t.amount > 0) AS to_wallet,
             count(*)::int AS legs, bool_and(t.voided_at IS NOT NULL) AS voided, max(c.name) AS category, min(t.id)::int AS leg_id
      FROM transactions t JOIN wallets w ON w.id = t.wallet_id LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.transfer_group_id IS NOT NULL AND extract(year FROM t.txn_date) = ${year}
      GROUP BY t.transfer_group_id
      ORDER BY min(t.txn_date) DESC, min(t.id) DESC
    ) transfers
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

/** Import legs that had no counterpart: kept as adjustments until paired or reclassified. */
export function getUnpaired(year: number) {
  return rows<LedgerRow>(sql`
    ${SELECT_LEDGER}
    WHERE t.voided_at IS NULL AND t.txn_type = 'adjustment' AND t.note LIKE 'Unpaired%'
      AND extract(year FROM t.txn_date) = ${year}
    ORDER BY t.txn_date`);
}

export async function getUnpairedPage(year: number, page: PageRequest): Promise<Paged<LedgerRow>> {
  const result = await rows<Counted<LedgerRow>>(sql`
    SELECT ledger.*, count(*) OVER () AS total_count FROM (
      ${SELECT_LEDGER}
      WHERE t.voided_at IS NULL AND t.txn_type = 'adjustment' AND t.note LIKE 'Unpaired%'
        AND extract(year FROM t.txn_date) = ${year}
      ORDER BY t.txn_date, t.id
    ) ledger LIMIT ${page.pageSize} OFFSET ${page.offset}`);
  return toPaged(
    result.map(({ total_count, ...row }) => {
      void total_count;
      return row;
    }),
    Number(result[0]?.total_count ?? 0),
    page,
  );
}

export function getAdjustments(year: number) {
  return rows<LedgerRow>(sql`
    ${SELECT_LEDGER}
    WHERE t.voided_at IS NULL AND t.txn_type = 'adjustment' AND extract(year FROM t.txn_date) = ${year}
    ORDER BY t.txn_date DESC, t.id DESC`);
}

export async function getAdjustmentsPage(
  year: number,
  page: PageRequest,
): Promise<Paged<LedgerRow>> {
  const result = await rows<Counted<LedgerRow>>(sql`
    SELECT ledger.*, count(*) OVER () AS total_count FROM (
      ${SELECT_LEDGER}
      WHERE t.voided_at IS NULL AND t.txn_type = 'adjustment' AND coalesce(t.note, '') NOT LIKE 'Unpaired%'
        AND extract(year FROM t.txn_date) = ${year}
      ORDER BY t.txn_date DESC, t.id DESC
    ) ledger LIMIT ${page.pageSize} OFFSET ${page.offset}`);
  return toPaged(
    result.map(({ total_count, ...row }) => {
      void total_count;
      return row;
    }),
    Number(result[0]?.total_count ?? 0),
    page,
  );
}
