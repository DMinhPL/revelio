'use server';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { dateOnly, exec, one, rows, sql, type Tx } from '@/core/db';
import { ActionError, createAction } from './_create-action';
import { signed } from '@/core/domain/money';
import {
  createTxnSchema,
  pairUnpairedSchema,
  reclassifySchema,
  splitIncomeSchema,
  transferSchema,
  updateTxnSchema,
  voidSchema,
} from '@/core/domain/schemas';
import { suggestCategoryFromHistory } from '@/core/queries/reports';
import { requireUser } from '@/core/auth';

async function nextSeq(tx: Tx, date: string): Promise<number> {
  const r = await one<{ n: number }>(
    sql`SELECT coalesce(max(seq), 0)::int + 1 AS n FROM transactions WHERE txn_date = ${date}::date`,
    tx,
  );
  return Math.min(r?.n ?? 1, 32000);
}

async function walletType(tx: Tx, id: number): Promise<string> {
  const w = await one<{ wallet_type: string }>(
    sql`SELECT wallet_type FROM wallets WHERE id = ${id}`,
    tx,
  );
  if (!w) throw new ActionError('Wallet not found');
  return w.wallet_type;
}

/**
 * Expense vs income comes from the category, never from the client. Transfer-type
 * categories (Savings, Credit Card Refill…) must go through createTransfer so they are
 * never counted as spending (sheet bug §3 #2).
 */
async function typeForCategory(tx: Tx, categoryId: number): Promise<'expense' | 'income'> {
  const c = await one<{ default_type: string; name: string }>(
    sql`SELECT default_type, name FROM categories WHERE id = ${categoryId}`,
    tx,
  );
  if (!c) throw new ActionError('Category not found');
  if (c.default_type === 'transfer' || c.default_type === 'card_payment') {
    throw new ActionError(
      `"${c.name}" moves money between your own wallets: add it on the Transfers page`,
    );
  }
  return c.default_type === 'income' ? 'income' : 'expense';
}

/** Add an expense or income (plan §8.2 quick-add). requestId makes double-submits harmless. */
export const createTransaction = createAction(
  createTxnSchema,
  async (input, { tx }) => {
    input.txnType = await typeForCategory(tx, input.categoryId);
    const importKey = input.requestId ? `req:${input.requestId}` : null;
    // skipDuplicates = ON CONFLICT DO NOTHING: a repeated requestId inserts nothing (import_key is unique)
    const inserted = await tx.transaction.createManyAndReturn({
      data: [
        {
          txnDate: dateOnly(input.txnDate),
          seq: await nextSeq(tx, input.txnDate),
          description: input.description,
          note: input.note ?? null,
          walletId: input.walletId,
          categoryId: input.categoryId,
          amount: signed(input.amount, input.direction),
          txnType: input.txnType,
          nature: input.nature ?? null,
          behavior: input.behavior ?? null,
          source: 'manual',
          importKey,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    return { id: inserted[0] ? Number(inserted[0].id) : null, duplicate: inserted.length === 0 };
  },
  { message: (r) => (r.duplicate ? 'Already saved' : 'Saved') },
);

export const updateTransaction = createAction(
  updateTxnSchema,
  async (input, { tx }) => {
    const cur = await one<{ txn_type: string; transfer_group_id: string | null }>(
      sql`SELECT txn_type, transfer_group_id FROM transactions WHERE id = ${input.id} AND voided_at IS NULL`,
      tx,
    );
    if (!cur) throw new ActionError('Transaction not found or voided');
    if (cur.transfer_group_id)
      throw new ActionError('Edit transfers from the Transfers page (both legs change together)');
    if (cur.txn_type === 'adjustment')
      throw new ActionError('Adjustments are immutable: void it and create a new one');
    input.txnType = await typeForCategory(tx, input.categoryId);
    await tx.transaction.update({
      where: { id: input.id },
      data: {
        txnDate: dateOnly(input.txnDate),
        description: input.description,
        note: input.note ?? null,
        walletId: input.walletId,
        categoryId: input.categoryId,
        amount: signed(input.amount, input.direction),
        txnType: input.txnType,
        nature: input.nature ?? null,
        behavior: input.behavior ?? null,
      },
    });
    return { id: input.id };
  },
  { message: 'Updated' },
);

/** Void (never delete). A transfer leg voids the whole group so balances stay paired. */
export const voidTransaction = createAction(
  voidSchema,
  async ({ id, reason }, { tx }) => {
    const voided = await exec(
      sql`
      UPDATE transactions SET voided_at = now(), void_reason = ${reason ?? 'Voided'}
      WHERE voided_at IS NULL AND (id = ${id}
         OR transfer_group_id = (SELECT transfer_group_id FROM transactions WHERE id = ${id} AND transfer_group_id IS NOT NULL))`,
      tx,
    );
    if (!voided) throw new ActionError('Nothing to void');
    return { voided };
  },
  { message: (r) => (r.voided > 1 ? `Voided ${r.voided} legs` : 'Voided') },
);

export const restoreTransaction = createAction(
  z.object({ id: z.coerce.number().int().positive() }),
  async ({ id }, { tx }) => {
    const restored = await exec(
      sql`
      UPDATE transactions SET voided_at = NULL, void_reason = NULL
      WHERE voided_at IS NOT NULL AND (id = ${id}
         OR transfer_group_id = (SELECT transfer_group_id FROM transactions WHERE id = ${id} AND transfer_group_id IS NOT NULL))`,
      tx,
    );
    return { restored };
  },
  { message: 'Restored' },
);

/** Two legs in one DB transaction; the deferred trigger rejects an unbalanced pair. */
export const createTransfer = createAction(
  transferSchema,
  async (input, { tx }) => {
    if (input.requestId) {
      const dup = await one(
        sql`SELECT 1 FROM transactions WHERE import_key = ${`req:${input.requestId}:out`}`,
        tx,
      );
      if (dup) return { groupId: null, duplicate: true };
    }
    const toType = await walletType(tx, input.toWalletId);
    const fromType = await walletType(tx, input.fromWalletId);
    const kind = toType === 'credit_card' ? 'card_payment' : 'transfer';
    if (fromType === 'credit_card' && kind === 'transfer') {
      // allowed (cash advance), but keep it visible
    }
    const groupId = randomUUID();
    const seq = await nextSeq(tx, input.txnDate);
    const description =
      input.description || (kind === 'card_payment' ? 'Credit card payment' : 'Transfer');
    const base = {
      txnDate: dateOnly(input.txnDate),
      description,
      note: input.note ?? null,
      categoryId: input.categoryId ?? null,
      txnType: kind,
      transferGroupId: groupId,
      source: 'manual' as const,
    } as const;
    await tx.transaction.createMany({
      data: [
        {
          ...base,
          seq,
          walletId: input.fromWalletId,
          amount: -input.amount,
          importKey: input.requestId ? `req:${input.requestId}:out` : null,
        },
        {
          ...base,
          seq: seq + 1,
          walletId: input.toWalletId,
          amount: input.amount,
          importKey: input.requestId ? `req:${input.requestId}:in` : null,
        },
      ],
    });
    return { groupId, duplicate: false };
  },
  { message: (r) => (r.duplicate ? 'Already saved' : 'Transfer saved') },
);

/** Split income across wallets (the sheet's tip: 15M → 12M Vietcombank + 3M Momo Saving). */
export const createSplitIncome = createAction(
  splitIncomeSchema,
  async (input, { tx }) => {
    const lines = input.walletIds
      .map((w, i) => ({ walletId: w, amount: input.amounts[i] }))
      .filter(
        (l): l is { walletId: number; amount: bigint } =>
          !!l.walletId && !!l.amount && l.amount !== 0n,
      );
    if (!lines.length) throw new ActionError('Add at least one wallet line');
    const sum = lines.reduce((s, l) => s + l.amount, 0n);
    if (sum !== input.total)
      throw new ActionError(
        `Lines add up to ${sum.toLocaleString('vi-VN')} ₫, total is ${input.total.toLocaleString('vi-VN')} ₫`,
      );
    if (input.requestId) {
      const dup = await one(
        sql`SELECT 1 FROM transactions WHERE import_key LIKE ${`req:${input.requestId}%`}`,
        tx,
      );
      if (dup) return { count: 0 };
    }
    let seq = await nextSeq(tx, input.txnDate);
    await tx.transaction.createMany({
      data: lines.map((l, i) => ({
        txnDate: dateOnly(input.txnDate),
        seq: seq++,
        description: input.description || 'Income',
        note: input.note ?? null,
        walletId: l.walletId,
        categoryId: input.categoryId,
        amount: l.amount < 0n ? -l.amount : l.amount,
        txnType: 'income' as const,
        source: 'manual' as const,
        importKey: input.requestId ? `req:${input.requestId}:${i}` : null,
      })),
    });
    return { count: lines.length };
  },
  { message: (r) => `Saved ${r.count} income line(s)` },
);

/** Turn an unpaired imported leg into a real transfer by adding its counterpart. */
export const pairUnpaired = createAction(
  pairUnpairedSchema,
  async ({ id, counterpartWalletId }, { tx }) => {
    const leg = await one<{
      txn_date: string;
      amount: string;
      wallet_id: number;
      description: string;
      category_id: number | null;
      txn_type: string;
      note: string | null;
    }>(
      sql`SELECT txn_date, amount, wallet_id, description, category_id, txn_type, note FROM transactions WHERE id = ${id} AND voided_at IS NULL`,
      tx,
    );
    if (!leg || leg.txn_type !== 'adjustment')
      throw new ActionError('Only unpaired import legs can be paired');
    if (leg.wallet_id === counterpartWalletId) throw new ActionError('Pick the other wallet');
    const [legType, otherType] = [
      await walletType(tx, leg.wallet_id),
      await walletType(tx, counterpartWalletId),
    ];
    const kind =
      legType === 'credit_card' || otherType === 'credit_card' ? 'card_payment' : 'transfer';
    const groupId = randomUUID();
    const cleanNote = (leg.note ?? '').replace(/^Unpaired [^—]*leg from import( — )?/, '') || null;
    await exec(
      sql`UPDATE transactions SET txn_type = ${kind}::txn_type, transfer_group_id = ${groupId}::uuid, note = ${cleanNote} WHERE id = ${id}`,
      tx,
    );
    await tx.transaction.create({
      data: {
        txnDate: dateOnly(leg.txn_date),
        seq: await nextSeq(tx, leg.txn_date),
        description: leg.description,
        note: 'Counterpart added when pairing',
        walletId: counterpartWalletId,
        categoryId: leg.category_id,
        amount: -BigInt(leg.amount),
        txnType: kind,
        transferGroupId: groupId,
        source: 'manual',
      },
    });
    return { groupId };
  },
  { message: 'Paired' },
);

/** Unpaired leg that really was spending / income. */
export const reclassifyUnpaired = createAction(
  reclassifySchema,
  async ({ id, txnType }, { tx }) => {
    const leg = await one<{ category_id: number | null; note: string | null }>(
      sql`SELECT category_id, note FROM transactions WHERE id = ${id} AND txn_type = 'adjustment' AND voided_at IS NULL`,
      tx,
    );
    if (!leg) throw new ActionError('Not an unpaired leg');
    let categoryId = leg.category_id;
    if (!categoryId) {
      const c = await one<{ id: number }>(
        sql`SELECT id FROM categories WHERE code = ${txnType === 'expense' ? 'ambiguous' : 'other_income'}`,
        tx,
      );
      categoryId = c?.id ?? null;
    }
    const cleanNote = (leg.note ?? '').replace(/^Unpaired [^—]*leg from import( — )?/, '') || null;
    await tx.transaction.updateMany({
      where: { id, voidedAt: null },
      data: { txnType, categoryId, note: cleanNote },
    });
    return { id };
  },
  { message: 'Reclassified' },
);

/** Category suggestion while typing (history first; plan §11 step 1). Read-only. */
export async function suggestCategory(description: string): Promise<number | null> {
  await requireUser();
  const d = String(description ?? '')
    .slice(0, 200)
    .trim();
  if (d.length < 2) return null;
  return suggestCategoryFromHistory(d);
}

/** Change history from audit_log, for the edit drawer. */
export async function transactionHistory(id: number) {
  await requireUser();
  return rows<{ action: string; changed_at: string; old_data: unknown; new_data: unknown }>(sql`
    SELECT action, changed_at, old_data, new_data FROM audit_log
    WHERE table_name = 'transactions' AND row_id = ${String(id)} ORDER BY id DESC LIMIT 20`);
}
