/**
 * Import engine (DB side). Used by Server Actions and by scripts/load-workbook.ts.
 *   stage()    keep every raw sheet row (import_rows) — the file itself is not stored
 *   preview()  dry run inside a rolled-back savepoint → counts + reconciliation (sheet vs app)
 *   commit()   apply for real + chosen reconciliation adjustments, one transaction
 *   undo()     void everything the batch inserted
 */
import { createHash } from 'node:crypto';
import { dateOnly, exec, inRolledBackSavepoint, rows, one, sql, type Tx } from '@/core/db/client';
import {
  buildPlan,
  type Catalog,
  type Plan,
  type PlannedTxn,
  type Resolutions,
  type StagedRow,
} from './normalize';
import type {
  Decision,
  MonthCounts,
  ParsedWorkbook,
  PreviewState,
  RawItem,
  ReconItem,
} from './types';

export class ImportError extends Error {}

export const sha256 = (buf: Uint8Array) => createHash('sha256').update(buf).digest('hex');

export async function loadCatalog(tx: Tx): Promise<Catalog> {
  // sequential: one transaction = one connection
  const wallets = await rows<Catalog['wallets'][number]>(
    sql`SELECT id, code, name, short_name, wallet_type, credit_limit FROM wallets WHERE archived_at IS NULL`,
    tx,
  );
  const walletAliases = await rows<Catalog['walletAliases'][number]>(
    sql`SELECT alias::text, wallet_id FROM wallet_aliases`,
    tx,
  );
  const categories = await rows<Catalog['categories'][number]>(
    sql`
    SELECT c.id, c.code, c.name, c.name_vi, c.default_type, g.flow
    FROM categories c JOIN category_groups g ON g.id = c.group_id WHERE c.archived_at IS NULL`,
    tx,
  );
  const categoryAliases = await rows<Catalog['categoryAliases'][number]>(
    sql`SELECT alias::text, category_id FROM category_aliases`,
    tx,
  );
  return { wallets, walletAliases, categories, categoryAliases };
}

export async function stage(
  tx: Tx,
  input: {
    fileName: string;
    sha: string;
    parsed: ParsedWorkbook;
    year: number;
    mode: 'merge' | 'replace_months';
  },
): Promise<number> {
  const batch = await one<{ id: number }>(
    sql`
    INSERT INTO import_batches (file_name, file_sha256, year, mode, status, rows_total, warnings)
    VALUES (${input.fileName}, ${input.sha}, ${input.year}, ${input.mode}, 'preview', ${input.parsed.rows.length},
            ${JSON.stringify(input.parsed.warnings)}::jsonb)
    RETURNING id`,
    tx,
  );
  const id = batch!.id;
  const CHUNK = 500;
  for (let i = 0; i < input.parsed.rows.length; i += CHUNK) {
    const chunk = input.parsed.rows.slice(i, i + CHUNK);
    const values = sql.join(
      chunk.map((r) => sql`(${id}, ${r.sheet}, ${r.row}, ${JSON.stringify(r.raw)}::jsonb, 'new')`),
      sql`, `,
    );
    await exec(
      sql`INSERT INTO import_rows (batch_id, sheet_name, row_number, raw, status) VALUES ${values}`,
      tx,
    );
  }
  return id;
}

async function loadStaged(tx: Tx, batchId: number): Promise<StagedRow[]> {
  const r = await rows<{ id: string; sheet_name: string; row_number: number; raw: RawItem }>(
    sql`SELECT id, sheet_name, row_number, raw FROM import_rows WHERE batch_id = ${batchId} ORDER BY id`,
    tx,
  );
  return r.map((x) => ({ id: Number(x.id), sheet: x.sheet_name, row: x.row_number, raw: x.raw }));
}

type Batch = {
  id: number;
  year: number;
  mode: 'merge' | 'replace_months';
  status: string;
  reconciliation: PreviewState | null;
};
async function loadBatch(tx: Tx, batchId: number): Promise<Batch> {
  const b = await one<Batch>(
    sql`SELECT id, year, mode, status, reconciliation FROM import_batches WHERE id = ${batchId} FOR UPDATE`,
    tx,
  );
  if (!b) throw new ImportError(`Import batch ${batchId} not found`);
  return b;
}

type ApplyStats = {
  new: number;
  updated: number;
  unchanged: number;
  stale: number;
  perMonth: Record<string, MonthCounts>;
  rowStatus: Map<number, 'new' | 'updated' | 'unchanged'>;
};

/** Write the plan. Used both for the dry run (inside a savepoint) and for the commit. */
async function applyPlan(tx: Tx, batch: Batch, plan: Plan): Promise<ApplyStats> {
  const year = batch.year;
  const months = [...new Set(plan.txns.map((t) => Number(t.txnDate.slice(5, 7))))];
  const stats: ApplyStats = {
    new: 0,
    updated: 0,
    unchanged: 0,
    stale: 0,
    perMonth: {},
    rowStatus: new Map(),
  };
  const bump = (t: PlannedTxn, k: keyof MonthCounts) => {
    const m = t.txnDate.slice(0, 7);
    (stats.perMonth[m] ??= { new: 0, updated: 0, unchanged: 0 })[k]++;
    stats[k]++;
    if (t.importRowId) stats.rowStatus.set(t.importRowId, k);
  };

  if (batch.mode === 'replace_months' && months.length) {
    // Void previously imported rows of these months (whole transfer groups); manual entries untouched.
    await exec(
      sql`
      WITH target AS (
        SELECT id, transfer_group_id FROM transactions
        WHERE source = 'import' AND voided_at IS NULL AND import_key NOT LIKE 'recon:%'
          AND extract(year FROM txn_date) = ${year} AND extract(month FROM txn_date) = ANY(${months}::int[])
      )
      UPDATE transactions SET voided_at = now(), void_reason = ${`Replaced by import batch ${batch.id}`}, import_key = NULL
      WHERE voided_at IS NULL AND (id IN (SELECT id FROM target)
         OR transfer_group_id IN (SELECT transfer_group_id FROM target WHERE transfer_group_id IS NOT NULL))`,
      tx,
    );
  }

  const keys = plan.txns.map((t) => t.key);
  const existing = new Map(
    (
      await rows<{
        id: string;
        import_key: string;
        category_id: number | null;
        note: string | null;
        txn_type: string;
        transfer_group_id: string | null;
        voided_at: string | null;
      }>(
        sql`SELECT id, import_key, category_id, note, txn_type, transfer_group_id, voided_at FROM transactions WHERE import_key = ANY(${keys}::text[])`,
        tx,
      )
    ).map((e) => [e.import_key, e]),
  );

  // Stale = imported rows of these months that are no longer in the file (merge mode reports them)
  if (batch.mode === 'merge' && months.length) {
    const s = await one<{ n: string }>(
      sql`
      SELECT count(*) AS n FROM transactions
      WHERE source = 'import' AND voided_at IS NULL AND import_key IS NOT NULL
        AND import_key NOT LIKE 'recon:%' AND import_key NOT LIKE 'inc:%'
        AND extract(year FROM txn_date) = ${year} AND extract(month FROM txn_date) = ANY(${months}::int[])
        AND NOT (import_key = ANY(${keys}::text[]))`,
      tx,
    );
    stats.stale = Number(s?.n ?? 0);
  }

  // Group planned pairs so both legs are decided together
  const pairs = new Map<string, PlannedTxn[]>();
  for (const t of plan.txns)
    if (t.pairKey) (pairs.get(t.pairKey) ?? pairs.set(t.pairKey, []).get(t.pairKey)!).push(t);

  const toInsert: (PlannedTxn & { groupId: string | null })[] = [];
  for (const [pairKey, legs] of pairs) {
    const ex = legs.map((l) => existing.get(l.key));
    if (ex.every((e) => !e)) {
      for (const l of legs) toInsert.push({ ...l, groupId: pairKey });
      legs.forEach((l) => bump(l, 'new'));
    } else if (ex.every((e) => e)) {
      legs.forEach((l) => bump(l, 'unchanged'));
    } else {
      // One leg already in the DB (from an earlier import): join it if it is an unpaired adjustment
      const known = ex.find((e) => e)!;
      const fresh = legs.filter((l, i) => !ex[i]);
      if (
        known.txn_type === 'adjustment' &&
        (known.note ?? '').startsWith('Unpaired') &&
        !known.voided_at
      ) {
        await exec(
          sql`UPDATE transactions SET txn_type = ${legs[0].txnType}::txn_type, transfer_group_id = ${pairKey}::uuid,
                             note = NULLIF(regexp_replace(note, '^Unpaired [^—]*leg from import( — )?', ''), '') WHERE id = ${known.id}`,
          tx,
        );
        for (const l of fresh) toInsert.push({ ...l, groupId: pairKey });
        legs.forEach((l, i) => bump(l, ex[i] ? 'updated' : 'new'));
      } else {
        for (const l of fresh) {
          toInsert.push({
            ...l,
            txnType: 'adjustment',
            groupId: null,
            note: `Unpaired leg from import${l.note ? ` — ${l.note}` : ''}`,
          });
          bump(l, 'new');
        }
        legs.forEach((l, i) => ex[i] && bump(l, 'unchanged'));
      }
    }
  }

  for (const t of plan.txns) {
    if (t.pairKey) continue;
    const e = existing.get(t.key);
    if (!e) {
      toInsert.push({ ...t, groupId: null });
      bump(t, 'new');
      continue;
    }
    const changed =
      !e.voided_at &&
      !e.transfer_group_id &&
      (e.category_id !== t.categoryId || (e.note ?? null) !== t.note || e.txn_type !== t.txnType);
    if (changed) {
      await exec(
        sql`
        UPDATE transactions SET category_id = ${t.categoryId}, note = ${t.note}, txn_type = ${t.txnType}::txn_type
        WHERE id = ${e.id}`,
        tx,
      );
      bump(t, 'updated');
    } else {
      bump(t, 'unchanged');
    }
  }

  const CHUNK = 400;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    await tx.transaction.createMany({
      data: toInsert.slice(i, i + CHUNK).map((t) => ({
        txnDate: dateOnly(t.txnDate),
        seq: t.seq,
        description: t.description,
        note: t.note,
        walletId: t.walletId,
        categoryId: t.categoryId,
        amount: t.amount,
        txnType: t.txnType,
        transferGroupId: t.groupId,
        source: 'import' as const,
        importBatchId: batch.id,
        importRowId: t.importRowId,
        importKey: t.key,
      })),
    });
  }

  for (const o of plan.openings) {
    await exec(
      sql`
      INSERT INTO wallet_year_openings (wallet_id, year, opening_balance, note)
      VALUES (${o.walletId}, ${year}, ${o.amount}, ${`From workbook (${o.label})`})
      ON CONFLICT (wallet_id, year) DO UPDATE SET opening_balance = EXCLUDED.opening_balance, note = EXCLUDED.note
      WHERE wallet_year_openings.opening_balance IS DISTINCT FROM EXCLUDED.opening_balance`,
      tx,
    );
  }
  for (const c of plan.cardChecks) {
    if (c.limit && c.limit > 0n) {
      await exec(
        sql`UPDATE wallets SET credit_limit = ${c.limit} WHERE id = ${c.walletId} AND credit_limit IS DISTINCT FROM ${c.limit}`,
        tx,
      );
    }
  }
  return stats;
}

async function reconcile(tx: Tx, year: number, plan: Plan): Promise<ReconItem[]> {
  const balances = new Map(
    (
      await rows<{ wallet_id: number; balance: string }>(
        sql`SELECT wallet_id, balance FROM fn_wallet_balances(${year})`,
        tx,
      )
    ).map((b) => [b.wallet_id, BigInt(b.balance)]),
  );
  const cards = new Map(
    (
      await rows<{ wallet_id: number; outstanding: string }>(
        sql`SELECT wallet_id, outstanding FROM fn_card_status(${year}, ${`${year}-12-31`}::date)`,
        tx,
      )
    ).map((c) => [c.wallet_id, BigInt(c.outstanding)]),
  );
  const items: ReconItem[] = [];
  for (const w of plan.walletChecks) {
    const app = balances.get(w.walletId) ?? 0n;
    items.push({
      key: `wallet:${w.code}`,
      kind: 'wallet',
      label: w.label,
      walletId: w.walletId,
      walletCode: w.code,
      sheet: String(w.sheetBalance),
      app: String(app),
      diff: String(w.sheetBalance - app),
      hints: w.hints,
    });
  }
  for (const c of plan.cardChecks) {
    if (c.outstanding === null) continue;
    const app = cards.get(c.walletId) ?? 0n;
    items.push({
      key: `card:${c.code}`,
      kind: 'card',
      label: `${c.label} — outstanding`,
      walletId: c.walletId,
      walletCode: c.code,
      sheet: String(c.outstanding),
      app: String(app),
      diff: String(c.outstanding - app),
      hints: c.hints,
    });
  }
  return items;
}

/** Dry run in a savepoint: nothing is kept except the returned state. */
export async function preview(
  tx: Tx,
  batchId: number,
  resolutions?: Resolutions,
): Promise<PreviewState> {
  const batch = await loadBatch(tx, batchId);
  if (batch.status !== 'preview')
    throw new ImportError(`Batch ${batchId} is already ${batch.status}`);
  const res = resolutions ?? batch.reconciliation?.resolutions ?? { wallets: {}, categories: {} };
  const staged = await loadStaged(tx, batchId);
  const catalog = await loadCatalog(tx);
  const plan = buildPlan(staged, catalog, res, batch.year);

  const { stats, items } = await inRolledBackSavepoint(tx, 'import_preview', async () => ({
    stats: await applyPlan(tx, batch, plan),
    items: await reconcile(tx, batch.year, plan),
  }));

  const state: PreviewState = {
    counts: {
      total: staged.length,
      new: stats.new,
      updated: stats.updated,
      unchanged: stats.unchanged,
      skipped: plan.skippedRowIds.length,
      perMonth: stats.perMonth,
    },
    unknownWallets: plan.unknownWallets,
    unknownCategories: plan.unknownCategories,
    resolutions: res,
    items,
    stale: stats.stale,
    generatedAt: new Date().toISOString(),
  };
  const fileWarnings = await one<{ warnings: string[] }>(
    sql`SELECT warnings FROM import_batches WHERE id = ${batchId}`,
    tx,
  );
  const parseWarnings = (fileWarnings?.warnings ?? []).filter((w) => !w.startsWith('[plan] '));
  await exec(
    sql`
    UPDATE import_batches SET reconciliation = ${JSON.stringify(state)}::jsonb,
           warnings = ${JSON.stringify([...parseWarnings, ...plan.warnings.map((w) => `[plan] ${w}`)])}::jsonb,
           rows_new = ${stats.new}, rows_updated = ${stats.updated}, rows_skipped = ${plan.skippedRowIds.length}
    WHERE id = ${batchId}`,
    tx,
  );
  return state;
}

export async function commit(
  tx: Tx,
  batchId: number,
  decisions: Record<string, Decision>,
  opts: { rememberAliases?: boolean; voidStale?: boolean } = {},
): Promise<{ new: number; updated: number; adjustments: number }> {
  const batch = await loadBatch(tx, batchId);
  if (batch.status !== 'preview' || !batch.reconciliation)
    throw new ImportError(`Batch ${batchId} cannot be committed (${batch.status})`);
  const res = batch.reconciliation.resolutions;
  const staged = await loadStaged(tx, batchId);
  const plan = buildPlan(staged, await loadCatalog(tx), res, batch.year);
  if (plan.unknownWallets.length)
    throw new ImportError(`Map these wallets first: ${plan.unknownWallets.join(', ')}`);
  if (plan.unknownCategories.length)
    throw new ImportError(`Map these categories first: ${plan.unknownCategories.join(', ')}`);

  const stats = await applyPlan(tx, batch, plan);

  if (opts.voidStale && batch.mode === 'merge') {
    const keys = plan.txns.map((t) => t.key);
    const months = [...new Set(plan.txns.map((t) => Number(t.txnDate.slice(5, 7))))];
    await exec(
      sql`
      WITH target AS (
        SELECT id, transfer_group_id FROM transactions
        WHERE source = 'import' AND voided_at IS NULL AND import_key IS NOT NULL
          AND import_key NOT LIKE 'recon:%' AND import_key NOT LIKE 'inc:%'
          AND extract(year FROM txn_date) = ${batch.year} AND extract(month FROM txn_date) = ANY(${months}::int[])
          AND NOT (import_key = ANY(${keys}::text[])))
      UPDATE transactions SET voided_at = now(), void_reason = ${`No longer in workbook (batch ${batchId})`}, import_key = NULL
      WHERE voided_at IS NULL AND (id IN (SELECT id FROM target)
         OR transfer_group_id IN (SELECT transfer_group_id FROM target WHERE transfer_group_id IS NOT NULL))`,
      tx,
    );
  }

  // Reconciliation: every difference needs a decision (plan §6.5 #4)
  const items = await reconcile(tx, batch.year, plan);
  const lastDate = plan.txns.reduce(
    (m, t) => (t.txnDate > m ? t.txnDate : m),
    `${batch.year}-01-01`,
  );
  let adjustments = 0;
  for (const it of items) {
    const diff = BigInt(it.diff);
    if (diff === 0n) continue;
    const d = decisions[it.key];
    if (!d)
      throw new ImportError(`Decide how to handle the difference on ${it.label} before committing`);
    const previewed = batch.reconciliation.items.find((x) => x.key === it.key);
    if (previewed && previewed.diff !== it.diff) {
      throw new ImportError(
        `${it.label} changed since the preview (${previewed.diff} → ${it.diff}). Refresh the preview.`,
      );
    }
    if (d.choice !== 'adjust') continue;
    const amount = it.kind === 'wallet' ? diff : -diff; // card: more sheet debt → more negative balance
    const why =
      d.reason?.trim() || (it.hints.length ? it.hints.join('; ') : 'difference with workbook');
    await tx.transaction.create({
      data: {
        txnDate: dateOnly(lastDate),
        description: `Reconcile with workbook — ${it.label}`,
        note: `Matches sheet value ${it.sheet} (${why})`,
        walletId: it.walletId,
        amount,
        txnType: 'adjustment',
        source: 'import',
        importBatchId: batchId,
        importKey: `recon:${batchId}:${it.key}`,
      },
    });
    adjustments++;
  }
  const after = await reconcile(tx, batch.year, plan);

  if (opts.rememberAliases !== false) {
    for (const [alias, walletId] of Object.entries(res.wallets)) {
      await exec(
        sql`INSERT INTO wallet_aliases (alias, wallet_id) VALUES (${alias}, ${walletId}) ON CONFLICT (alias) DO NOTHING`,
        tx,
      );
    }
    for (const [alias, categoryId] of Object.entries(res.categories)) {
      await exec(
        sql`INSERT INTO category_aliases (alias, category_id) VALUES (${alias}, ${categoryId}) ON CONFLICT (alias) DO NOTHING`,
        tx,
      );
    }
  }

  // Row statuses for traceability
  const byStatus: Record<string, number[]> = { new: [], updated: [], unchanged: [] };
  for (const [rowId, s] of stats.rowStatus) byStatus[s].push(rowId);
  for (const [s, ids] of Object.entries(byStatus)) {
    if (ids.length)
      await exec(sql`UPDATE import_rows SET status = ${s} WHERE id = ANY(${ids}::bigint[])`, tx);
  }
  if (plan.skippedRowIds.length) {
    await exec(
      sql`UPDATE import_rows SET status = 'skipped' WHERE id = ANY(${plan.skippedRowIds}::bigint[])`,
      tx,
    );
  }

  const state: PreviewState = { ...batch.reconciliation, items, decisions, after };
  await exec(
    sql`
    UPDATE import_batches SET status = 'committed', committed_at = now(),
           rows_new = ${stats.new}, rows_updated = ${stats.updated}, rows_skipped = ${plan.skippedRowIds.length},
           reconciliation = ${JSON.stringify(state)}::jsonb
    WHERE id = ${batchId}`,
    tx,
  );
  return { new: stats.new, updated: stats.updated, adjustments };
}

/** Void every row the batch inserted (whole transfer groups). Keys are released so a re-import works. */
export async function undo(tx: Tx, batchId: number): Promise<number> {
  const batch = await loadBatch(tx, batchId);
  if (batch.status !== 'committed')
    throw new ImportError(`Only committed batches can be undone (batch is ${batch.status})`);
  const voided = await exec(
    sql`
    WITH target AS (SELECT id, transfer_group_id FROM transactions WHERE import_batch_id = ${batchId} AND voided_at IS NULL)
    UPDATE transactions SET voided_at = now(), void_reason = ${`Import batch ${batchId} undone`}, import_key = NULL
    WHERE voided_at IS NULL AND (id IN (SELECT id FROM target)
       OR transfer_group_id IN (SELECT transfer_group_id FROM target WHERE transfer_group_id IS NOT NULL))`,
    tx,
  );
  await exec(sql`UPDATE import_batches SET status = 'undone' WHERE id = ${batchId}`, tx);
  return voided;
}
