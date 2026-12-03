'use server';

import { dateOnly, exec, one, sql } from '@/core/db';
import { ActionError, createAction } from './_create-action';
import {
  aliasSchema, categorySchema, groupSchema, idSchema, mergeSchema, removeAliasSchema, walletSchema,
} from '@/core/domain/schemas';

// ------------------------------------------------------------------ groups
export const saveGroup = createAction(
  groupSchema,
  async ({ id, ...g }, { tx }) => {
    const data = { code: g.code, name: g.name, nameVi: g.nameVi, flow: g.flow, color: g.color ?? null, sortOrder: g.sortOrder };
    if (id) {
      await tx.categoryGroup.update({ where: { id }, data });
      return { id };
    }
    const row = await tx.categoryGroup.create({ data, select: { id: true } });
    return { id: row.id };
  },
  { message: 'Group saved' },
);

export const archiveGroup = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.categoryGroup.update({ where: { id }, data: { archivedAt: new Date() } });
  return { id };
}, { message: 'Group archived' });

export const restoreGroup = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.categoryGroup.update({ where: { id }, data: { archivedAt: null } });
  return { id };
}, { message: 'Group restored' });

export const deleteGroup = createAction(idSchema, async ({ id }, { tx }) => {
  await exec(sql`SELECT fn_delete_group(${id}::smallint)`, tx);
  return { id };
}, { message: 'Group deleted' });

// ------------------------------------------------------------------ categories
export const saveCategory = createAction(
  categorySchema,
  async ({ id, ...c }, { tx }) => {
    if (id && c.parentId === id) throw new ActionError('A category cannot be its own parent');
    const data = {
      groupId: c.groupId, parentId: c.parentId ?? null, code: c.code, name: c.name, nameVi: c.nameVi ?? null,
      defaultType: c.defaultType, defaultNature: c.defaultNature, defaultBehavior: c.defaultBehavior,
      color: c.color ?? null, sortOrder: c.sortOrder,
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

export const archiveCategory = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.category.update({ where: { id }, data: { archivedAt: new Date() } });
  return { id };
}, { message: 'Category archived' });

export const restoreCategory = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.category.update({ where: { id }, data: { archivedAt: null } });
  return { id };
}, { message: 'Category restored' });

export const deleteCategory = createAction(idSchema, async ({ id }, { tx }) => {
  await exec(sql`SELECT fn_delete_category(${id}::smallint)`, tx);
  return { id };
}, { message: 'Category deleted' });

export const mergeCategories = createAction(mergeSchema, async ({ fromId, intoId }, { tx }) => {
  const r = await one<{ moved: number }>(sql`SELECT fn_merge_categories(${fromId}::smallint, ${intoId}::smallint) AS moved`, tx);
  return { moved: Number(r?.moved ?? 0) };
}, { message: (r) => `Merged — ${r.moved} transactions moved` });

export const addCategoryAlias = createAction(aliasSchema, async ({ targetId, alias }, { tx }) => {
  await tx.categoryAlias.create({ data: { alias, categoryId: targetId } });
  return { alias };
}, { message: 'Alias added' });

export const removeCategoryAlias = createAction(removeAliasSchema, async ({ alias }, { tx }) => {
  await exec(sql`DELETE FROM category_aliases WHERE alias = ${alias}`, tx);
  return { alias };
}, { message: 'Alias removed' });

// ------------------------------------------------------------------ wallets
export const saveWallet = createAction(
  walletSchema,
  async ({ id, ...w }, { tx }) => {
    const isCard = w.walletType === 'credit_card';
    const isInvestment = w.walletType === 'investment';
    if (isCard && !w.creditLimit) throw new ActionError('Credit cards need a credit limit');
    const data = {
      code: w.code, name: w.name, shortName: w.shortName, walletType: w.walletType, institution: w.institution ?? null,
      isSpendable: isCard ? false : w.isSpendable,
      allowInLedger: w.allowInLedger,
      creditLimit: isCard ? (w.creditLimit ?? null) : null,
      marketValue: isInvestment ? (w.marketValue ?? null) : null,
      marketValueOn: isInvestment && w.marketValueOn ? dateOnly(w.marketValueOn) : null,
      color: w.color ?? null, sortOrder: w.sortOrder,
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

export const archiveWallet = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.wallet.update({ where: { id }, data: { archivedAt: new Date() } });
  return { id };
}, { message: 'Wallet archived' });

export const restoreWallet = createAction(idSchema, async ({ id }, { tx }) => {
  await tx.wallet.update({ where: { id }, data: { archivedAt: null } });
  return { id };
}, { message: 'Wallet restored' });

export const deleteWallet = createAction(idSchema, async ({ id }, { tx }) => {
  await exec(sql`SELECT fn_delete_wallet(${id}::smallint)`, tx);
  return { id };
}, { message: 'Wallet deleted' });

export const addWalletAlias = createAction(aliasSchema, async ({ targetId, alias }, { tx }) => {
  await tx.walletAlias.create({ data: { alias, walletId: targetId } });
  return { alias };
}, { message: 'Alias added' });

export const removeWalletAlias = createAction(removeAliasSchema, async ({ alias }, { tx }) => {
  await exec(sql`DELETE FROM wallet_aliases WHERE alias = ${alias}`, tx);
  return { alias };
}, { message: 'Alias removed' });
