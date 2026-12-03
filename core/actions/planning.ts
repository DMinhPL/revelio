'use server';

import { dateOnly, exec, one, sql } from '@/core/db';
import { ActionError, createAction } from './_create-action';
import {
  budgetSchema,
  copyBudgetsSchema,
  idSchema,
  markPaidSchema,
  openingSchema,
  reconcileSchema,
  reconcileWalletSchema,
  subscriptionSchema,
  yearSchema,
} from '@/core/domain/schemas';
import { parts } from '@/core/domain/dates';

// ------------------------------------------------------------------ budgets
export const upsertBudget = createAction(
  budgetSchema,
  async (b, { tx }) => {
    const data = {
      year: b.year,
      month: b.month ?? null,
      categoryId: b.categoryId,
      groupId: b.groupId,
      amount: b.amount,
      note: b.note ?? null,
    };
    if (b.id) {
      await tx.budget.update({ where: { id: b.id }, data });
      return { id: b.id };
    }
    const existing = await one<{ id: number }>(
      sql`
      SELECT id FROM budgets WHERE year = ${b.year} AND coalesce(month, 0) = ${b.month ?? 0}
        AND coalesce(category_id, 0) = ${b.categoryId ?? 0} AND coalesce(group_id, 0) = ${b.groupId ?? 0}`,
      tx,
    );
    if (existing) {
      await tx.budget.update({
        where: { id: existing.id },
        data: { amount: b.amount, note: b.note ?? null },
      });
      return { id: existing.id };
    }
    const row = await tx.budget.create({ data, select: { id: true } });
    return { id: row.id };
  },
  { message: 'Budget saved' },
);

export const deleteBudget = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.budget.deleteMany({ where: { id } });
    return { id };
  },
  { message: 'Budget removed' },
);

export const copyBudgetsToYear = createAction(
  copyBudgetsSchema,
  async ({ fromYear, toYear }, { tx }) => {
    if (fromYear === toYear) throw new ActionError('Pick a different year');
    const copied = await exec(
      sql`
    INSERT INTO budgets (year, month, category_id, group_id, amount, note)
    SELECT ${toYear}, month, category_id, group_id, amount, note FROM budgets WHERE year = ${fromYear}
    ON CONFLICT DO NOTHING`,
      tx,
    );
    return { copied };
  },
  { message: (r) => `Copied ${r.copied} budgets` },
);

// ------------------------------------------------------------------ subscriptions
export const saveSubscription = createAction(
  subscriptionSchema,
  async ({ id, ...s }, { tx }) => {
    const data = {
      service: s.service,
      amount: s.amount,
      billingDay: s.billingDay,
      walletId: s.walletId ?? null,
      categoryId: s.categoryId ?? null,
      accountLabel: s.accountLabel ?? null,
      active: s.active,
    };
    if (id) {
      await tx.subscription.update({ where: { id }, data });
      return { id };
    }
    const row = await tx.subscription.create({
      data: { ...data, active: true },
      select: { id: true },
    });
    return { id: row.id };
  },
  { message: 'Subscription saved' },
);

export const toggleSubscription = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await exec(
      sql`UPDATE subscriptions SET active = NOT active,
    ended_on = CASE WHEN active THEN today_vn() ELSE NULL END WHERE id = ${id}`,
      tx,
    );
    return { id };
  },
  { message: 'Subscription updated' },
);

/** "Mark paid" creates the expense row, linked to the subscription. */
export const markSubscriptionPaid = createAction(
  markPaidSchema,
  async (input, { tx }) => {
    const s = await one<{ service: string; amount: string; category_id: number | null }>(
      sql`SELECT service, amount, category_id FROM subscriptions WHERE id = ${input.id}`,
      tx,
    );
    if (!s) throw new ActionError('Subscription not found');
    const amount = input.amount ?? BigInt(s.amount);
    if (amount <= 0n) throw new ActionError('This subscription is free: nothing to pay');
    let categoryId = s.category_id;
    if (!categoryId)
      categoryId =
        (await one<{ id: number }>(sql`SELECT id FROM categories WHERE code = 'subscription'`, tx))
          ?.id ?? null;
    if (!categoryId) throw new ActionError('Pick a category for this subscription first');
    const p = parts(input.txnDate);
    const dup = await one(
      sql`SELECT 1 FROM transactions WHERE subscription_id = ${input.id} AND voided_at IS NULL
    AND extract(year FROM txn_date) = ${p.year} AND extract(month FROM txn_date) = ${p.month}`,
      tx,
    );
    if (dup) throw new ActionError(`${s.service} is already paid for this month`);
    const row = await tx.transaction.create({
      data: {
        txnDate: dateOnly(input.txnDate),
        description: s.service,
        walletId: input.walletId,
        categoryId,
        amount: -amount,
        txnType: 'expense',
        subscriptionId: input.id,
        source: 'subscription',
      },
      select: { id: true },
    });
    return { id: Number(row.id) };
  },
  { message: 'Marked paid' },
);

// ------------------------------------------------------------------ years
export const setOpeningBalance = createAction(
  openingSchema,
  async (o, { tx }) => {
    await exec(
      sql`
    INSERT INTO wallet_year_openings (wallet_id, year, opening_balance, note)
    VALUES (${o.walletId}, ${o.year}, ${o.openingBalance}, ${o.note ?? null})
    ON CONFLICT (wallet_id, year) DO UPDATE SET opening_balance = EXCLUDED.opening_balance, note = EXCLUDED.note`,
      tx,
    );
    return { walletId: o.walletId };
  },
  { message: 'Opening balance saved' },
);

export const rolloverYear = createAction(
  yearSchema,
  async ({ year }, { tx }) => {
    const already = await one(
      sql`SELECT 1 FROM transactions WHERE source = 'system' AND description = 'Opening debt'
    AND txn_date = make_date(${year + 1}, 1, 1) AND voided_at IS NULL`,
      tx,
    );
    if (already)
      throw new ActionError(
        `${year + 1} was already started (opening debt rows exist). Void them first to redo.`,
      );
    const r = await one<{ n: number }>(sql`SELECT fn_rollover_year(${year}) AS n`, tx);
    await exec(
      sql`
    INSERT INTO budgets (year, month, category_id, group_id, amount, note)
    SELECT ${year + 1}, month, category_id, group_id, amount, note FROM budgets WHERE year = ${year}
    ON CONFLICT DO NOTHING`,
      tx,
    );
    return { wallets: Number(r?.n ?? 0) };
  },
  { message: (r) => `Opening balances written for ${r.wallets} wallets; budgets copied` },
);

export const lockYear = createAction(
  yearSchema,
  async ({ year }, { tx }) => {
    await exec(sql`INSERT INTO locked_years (year) VALUES (${year}) ON CONFLICT DO NOTHING`, tx);
    return { year };
  },
  { message: 'Year locked' },
);

export const unlockYear = createAction(
  yearSchema,
  async ({ year }, { tx }) => {
    await exec(sql`DELETE FROM locked_years WHERE year = ${year}`, tx);
    return { year };
  },
  { message: 'Year unlocked' },
);

// ------------------------------------------------------------------ cards
/**
 * Statement reconciliation (F10): correction = (limit − statement available) − computed outstanding.
 * Without `confirm` it only previews; with it, a dated adjustment is written.
 */
export const reconcileCard = createAction(
  reconcileSchema,
  async (input, { tx }) => {
    const y = parts(input.reconciledOn).year;
    const card = await one<{ credit_limit: string; outstanding: string; name: string }>(
      sql`
    SELECT credit_limit, outstanding, name FROM fn_card_status(${y}, ${input.reconciledOn}::date) WHERE wallet_id = ${input.walletId}`,
      tx,
    );
    if (!card) throw new ActionError('Not an active credit card');
    const limit = BigInt(card.credit_limit);
    if (input.statementAvailable > limit)
      throw new ActionError('Available credit cannot exceed the limit');
    const computed = BigInt(card.outstanding);
    const target = limit - input.statementAvailable;
    const correction = target - computed;
    if (!input.confirm)
      return {
        preview: true,
        computed: String(computed),
        target: String(target),
        correction: String(correction),
      };

    let adjustmentTxnId: bigint | null = null;
    if (correction !== 0n) {
      const row = await tx.transaction.create({
        data: {
          txnDate: dateOnly(input.reconciledOn),
          description: `Statement reconciliation — ${card.name}`,
          note:
            input.note ||
            `Statement shows ${input.statementAvailable.toLocaleString('vi-VN')} ₫ available`,
          walletId: input.walletId,
          amount: -correction,
          txnType: 'adjustment',
          source: 'manual',
        },
        select: { id: true },
      });
      adjustmentTxnId = row.id;
    }
    await tx.cardReconciliation.create({
      data: {
        walletId: input.walletId,
        reconciledOn: dateOnly(input.reconciledOn),
        statementAvailable: input.statementAvailable,
        computedOutstanding: computed,
        correction,
        adjustmentTxnId,
        note: input.note ?? null,
      },
    });
    return {
      preview: false,
      computed: String(computed),
      target: String(target),
      correction: String(correction),
    };
  },
  { message: (r) => (r.preview ? 'Preview ready' : 'Reconciled') },
);

/** Reconcile a non-card wallet to the amount shown by the bank or e-wallet. */
export const reconcileWallet = createAction(
  reconcileWalletSchema,
  async (input, { tx }) => {
    const year = parts(input.reconciledOn).year;
    const wallet = await one<{
      name: string;
      wallet_type: string;
      archived_at: string | null;
      balance: string;
    }>(
      sql`
    SELECT w.name, w.wallet_type, w.archived_at, b.balance
    FROM wallets w
    JOIN fn_wallet_balances(${year}, ${input.reconciledOn}::date) b ON b.wallet_id = w.id
    WHERE w.id = ${input.walletId}`,
      tx,
    );
    if (!wallet || wallet.archived_at) throw new ActionError('Wallet not found or archived');
    if (wallet.wallet_type === 'credit_card')
      throw new ActionError('Credit cards use statement reconciliation');
    const computed = BigInt(wallet.balance);
    const difference = input.realBalance - computed;
    if (!input.confirm)
      return {
        preview: true,
        computed: String(computed),
        target: String(input.realBalance),
        correction: String(difference),
      };
    let adjustmentTxnId: bigint | null = null;
    if (difference !== 0n) {
      const row = await tx.transaction.create({
        data: {
          txnDate: dateOnly(input.reconciledOn),
          description: `Balance reconciliation — ${wallet.name}`,
          note:
            input.note ||
            `Real balance ${input.realBalance.toLocaleString('vi-VN')} ₫ (app showed ${computed.toLocaleString('vi-VN')} ₫)`,
          walletId: input.walletId,
          amount: difference,
          txnType: 'adjustment',
          source: 'manual',
        },
        select: { id: true },
      });
      adjustmentTxnId = row.id;
    }
    return {
      preview: false,
      computed: String(computed),
      target: String(input.realBalance),
      correction: String(difference),
      adjustmentTxnId: adjustmentTxnId ? Number(adjustmentTxnId) : null,
    };
  },
  { message: (r) => (r.preview ? 'Preview ready' : 'Wallet reconciled') },
);
