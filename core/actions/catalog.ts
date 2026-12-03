'use server';

import { dateOnly, exec, one, sql } from '@/core/db';
import { ActionError, createAction } from './_create-action';
import {
  aliasSchema,
  archiveWalletSchema,
  categorySchema,
  groupSchema,
  idSchema,
  mergeSchema,
  removeAliasSchema,
  walletSchema,
} from '@/core/domain/schemas';

// ------------------------------------------------------------------ groups
export const saveGroup = createAction(
  groupSchema,
  async ({ id, ...g }, { tx }) => {
    const data = {
      code: g.code,
      name: g.name,
      nameVi: g.nameVi,
      flow: g.flow,
      color: g.color ?? null,
      sortOrder: g.sortOrder,
    };
    if (id) {
      await tx.categoryGroup.update({ where: { id }, data });
      return { id };
    }
    const row = await tx.categoryGroup.create({ data, select: { id: true } });
    return { id: row.id };
  },
  { message: 'Group saved' },
);

export const archiveGroup = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.categoryGroup.update({ where: { id }, data: { archivedAt: new Date() } });
    return { id };
  },
  { message: 'Group archived' },
);

export const restoreGroup = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.categoryGroup.update({ where: { id }, data: { archivedAt: null } });
    return { id };
  },
  { message: 'Group restored' },
);

export const deleteGroup = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await exec(sql`SELECT fn_delete_group(${id}::smallint)`, tx);
    return { id };
  },
  { message: 'Group deleted' },
);

// ------------------------------------------------------------------ categories
export const saveCategory = createAction(
  categorySchema,
  async ({ id, ...c }, { tx }) => {
    if (id && c.parentId === id) throw new ActionError('A category cannot be its own parent');
    const data = {
      groupId: c.groupId,
      parentId: c.parentId ?? null,
      code: c.code,
      name: c.name,
      nameVi: c.nameVi ?? null,
      defaultType: c.defaultType,
      defaultNature: c.defaultNature,
      defaultBehavior: c.defaultBehavior,
      color: c.color ?? null,
      sortOrder: c.sortOrder,
    };
    if (id) {
      await tx.category.update({ where: { id }, data });
      return { id };
    }
    const row = await tx.category.create({ data, select: { id: true } });
    return { id: row.id };
  },
  { message: 'Category saved' },
);

export const archiveCategory = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.category.update({ where: { id }, data: { archivedAt: new Date() } });
    return { id };
  },
  { message: 'Category archived' },
);

export const restoreCategory = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.category.update({ where: { id }, data: { archivedAt: null } });
    return { id };
  },
  { message: 'Category restored' },
);

export const deleteCategory = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await exec(sql`SELECT fn_delete_category(${id}::smallint)`, tx);
    return { id };
  },
  { message: 'Category deleted' },
);

export const mergeCategories = createAction(
  mergeSchema,
  async ({ fromId, intoId }, { tx }) => {
    const r = await one<{ moved: number }>(
      sql`SELECT fn_merge_categories(${fromId}::smallint, ${intoId}::smallint) AS moved`,
      tx,
    );
    return { moved: Number(r?.moved ?? 0) };
  },
  { message: (r) => `Merged — ${r.moved} transactions moved` },
);

export const addCategoryAlias = createAction(
  aliasSchema,
  async ({ targetId, alias }, { tx }) => {
    await tx.categoryAlias.create({ data: { alias, categoryId: targetId } });
    return { alias };
  },
  { message: 'Alias added' },
);

export const removeCategoryAlias = createAction(
  removeAliasSchema,
  async ({ alias }, { tx }) => {
    await exec(sql`DELETE FROM category_aliases WHERE alias = ${alias}`, tx);
    return { alias };
  },
  { message: 'Alias removed' },
);

// ------------------------------------------------------------------ wallets
export const saveWallet = createAction(
  walletSchema,
  async ({ id, ...w }, { tx }) => {
    const isCard = w.walletType === 'credit_card';
    const isInvestment = w.walletType === 'investment';
    if (isCard && !w.creditLimit) throw new ActionError('Credit cards need a credit limit');
    const data = {
      code: w.code,
      name: w.name,
      shortName: w.shortName,
      walletType: w.walletType,
      institution: w.institution ?? null,
      isSpendable: isCard ? false : w.isSpendable,
      allowInLedger: w.allowInLedger,
      creditLimit: isCard ? (w.creditLimit ?? null) : null,
      marketValue: isInvestment ? (w.marketValue ?? null) : null,
      marketValueOn: isInvestment && w.marketValueOn ? dateOnly(w.marketValueOn) : null,
      color: w.color ?? null,
      sortOrder: w.sortOrder,
    };
    if (id) {
      await tx.wallet.update({ where: { id }, data });
      return { id };
    }
    const row = await tx.wallet.create({ data, select: { id: true } });
    return { id: row.id };
  },
  { message: 'Wallet saved' },
);

export const archiveWallet = createAction(
  archiveWalletSchema,
  async ({ id, resolution, moveToWalletId }, { tx }) => {
    const wallet = await one<{ name: string; wallet_type: string; balance: string }>(
      sql`
    SELECT w.name, w.wallet_type, fn_wallet_current_balance(w.id) AS balance FROM wallets w WHERE w.id = ${id}`,
      tx,
    );
    if (!wallet) throw new ActionError('Wallet not found');
    if (wallet.wallet_type === 'credit_card')
      throw new ActionError('Archive a card only after its balance is zero');
    const balance = BigInt(wallet.balance);
    if (balance !== 0n && !resolution)
      throw new ActionError('Choose how to empty this wallet before archiving');
    const date = await one<{ today: string }>(sql`SELECT today_vn()::text AS today`, tx);
    if (balance !== 0n && resolution === 'move') {
      if (!moveToWalletId || moveToWalletId === id)
        throw new ActionError('Choose a different destination wallet');
      const target = await one<{ archived_at: string | null }>(
        sql`SELECT archived_at FROM wallets WHERE id = ${moveToWalletId}`,
        tx,
      );
      if (!target || target.archived_at)
        throw new ActionError('Destination wallet not found or archived');
      const seq = await one<{ seq: number }>(
        sql`SELECT coalesce(max(seq), 0)::int + 1 AS seq FROM transactions WHERE txn_date = ${date?.today}::date`,
        tx,
      );
      const group = crypto.randomUUID();
      await tx.transaction.createMany({
        data: [
          {
            txnDate: dateOnly(date!.today),
            seq: seq!.seq,
            description: `Archive balance — ${wallet.name}`,
            note: 'Moved before archive',
            walletId: id,
            amount: -balance,
            txnType: 'transfer',
            transferGroupId: group,
            source: 'manual',
          },
          {
            txnDate: dateOnly(date!.today),
            seq: seq!.seq + 1,
            description: `Archive balance — ${wallet.name}`,
            note: 'Moved before archive',
            walletId: moveToWalletId,
            amount: balance,
            txnType: 'transfer',
            transferGroupId: group,
            source: 'manual',
          },
        ],
      });
    }
    if (balance !== 0n && resolution === 'writeOff') {
      await tx.transaction.create({
        data: {
          txnDate: dateOnly(date!.today),
          description: `Balance write-off — ${wallet.name}`,
          note: 'Written off before archive',
          walletId: id,
          amount: -balance,
          txnType: 'adjustment',
          source: 'manual',
        },
      });
    }
    await tx.wallet.update({ where: { id }, data: { archivedAt: new Date() } });
    return { id };
  },
  { message: 'Wallet archived' },
);

export const restoreWallet = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await tx.wallet.update({ where: { id }, data: { archivedAt: null } });
    return { id };
  },
  { message: 'Wallet restored' },
);

export const deleteWallet = createAction(
  idSchema,
  async ({ id }, { tx }) => {
    await exec(sql`SELECT fn_delete_wallet(${id}::smallint)`, tx);
    return { id };
  },
  { message: 'Wallet deleted' },
);

export const addWalletAlias = createAction(
  aliasSchema,
  async ({ targetId, alias }, { tx }) => {
    await tx.walletAlias.create({ data: { alias, walletId: targetId } });
    return { alias };
  },
  { message: 'Alias added' },
);

export const removeWalletAlias = createAction(
  removeAliasSchema,
  async ({ alias }, { tx }) => {
    await exec(sql`DELETE FROM wallet_aliases WHERE alias = ${alias}`, tx);
    return { alias };
  },
  { message: 'Alias removed' },
);
