/**
 * Zod schemas shared by forms (browser) and Server Actions (server).
 * Every action parses its input again: the client is never trusted.
 */
import { z } from 'zod';
import { parseMoneyInput } from './money';

const blankToUndef = (v: unknown) => (v === '' || v === null ? undefined : v);

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-09-14');
export const id = z.coerce.number().int().positive();
export const optId = z.preprocess(blankToUndef, z.coerce.number().int().positive().optional());
export const optText = (max = 2000) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(max).optional(),
  );
export const checkbox = z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean());
export const year = z.coerce.number().int().min(2000).max(2100);
export const optMonth = z.preprocess(
  blankToUndef,
  z.coerce.number().int().min(1).max(12).optional(),
);
export const hexColor = z.preprocess(
  blankToUndef,
  z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #DC3434')
    .optional(),
);

/** Money typed by a person → bigint. Rejects decimals and text. */
export const money = z.union([z.string(), z.number(), z.bigint()]).transform((v, ctx) => {
  const parsed = typeof v === 'bigint' ? v : parseMoneyInput(String(v));
  if (parsed === null) {
    ctx.addIssue({
      code: 'custom',
      message: 'Enter a whole VND amount, e.g. 35000, 35.000 or 35k',
    });
    return z.NEVER;
  }
  return parsed;
});
export const nonZeroMoney = money.refine((v) => v !== 0n, 'Amount cannot be 0');
export const positiveMoney = money.refine((v) => v > 0n, 'Amount must be greater than 0');
export const optMoney = z.preprocess(blankToUndef, money.optional());

export const walletTypes = [
  'cash',
  'bank',
  'ewallet',
  'savings',
  'investment',
  'credit_card',
] as const;
export const txnTypes = ['expense', 'income', 'transfer', 'card_payment', 'adjustment'] as const;
export const natures = ['essential', 'discretionary', 'obligation', 'saving', 'other'] as const;
export const behaviors = ['fixed', 'variable'] as const;
export const flows = ['expense', 'income', 'transfer'] as const;

const optNature = z.preprocess(blankToUndef, z.enum(natures).optional());
const optBehavior = z.preprocess(blankToUndef, z.enum(behaviors).optional());

// ---------------------------------------------------------------- transactions
export const createTxnSchema = z.object({
  requestId: z.preprocess(blankToUndef, z.uuid().optional()),
  txnDate: isoDate,
  description: z.string().trim().max(500).default(''),
  note: optText(),
  walletId: id,
  categoryId: id,
  amount: nonZeroMoney,
  direction: z.enum(['out', 'in']).default('out'),
  txnType: z.enum(['expense', 'income']).default('expense'),
  nature: optNature,
  behavior: optBehavior,
});

export const updateTxnSchema = createTxnSchema.omit({ requestId: true }).extend({ id });

export const voidSchema = z.object({ id, reason: optText(500) });

export const transferSchema = z
  .object({
    requestId: z.preprocess(blankToUndef, z.uuid().optional()),
    txnDate: isoDate,
    fromWalletId: id,
    toWalletId: id,
    amount: positiveMoney,
    description: z.string().trim().max(500).default(''),
    categoryId: optId,
    note: optText(),
  })
  .refine((v) => v.fromWalletId !== v.toWalletId, {
    message: 'Pick two different wallets',
    path: ['toWalletId'],
  });

export const splitIncomeSchema = z.object({
  requestId: z.preprocess(blankToUndef, z.uuid().optional()),
  txnDate: isoDate,
  categoryId: id,
  description: z.string().trim().max(500).default(''),
  note: optText(),
  total: positiveMoney,
  walletIds: z.array(optId).default([]),
  amounts: z.array(z.preprocess(blankToUndef, money.optional())).default([]),
});

export const pairUnpairedSchema = z.object({ id, counterpartWalletId: id });
export const reclassifySchema = z.object({ id, txnType: z.enum(['expense', 'income']) });

// ---------------------------------------------------------------- catalog
export const groupSchema = z.object({
  id: optId,
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/, 'lowercase letters, digits and _'),
  name: z.string().trim().min(1).max(80),
  nameVi: z.string().trim().min(1).max(80),
  flow: z.enum(flows),
  color: hexColor,
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const categorySchema = z.object({
  id: optId,
  groupId: id,
  parentId: optId,
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/, 'lowercase letters, digits and _'),
  name: z.string().trim().min(1).max(80),
  nameVi: optText(80),
  defaultType: z.enum(txnTypes).default('expense'),
  defaultNature: z.enum(natures).default('other'),
  defaultBehavior: z.enum(behaviors).default('variable'),
  color: hexColor,
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const walletSchema = z.object({
  id: optId,
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/, 'lowercase letters, digits and _'),
  name: z.string().trim().min(1).max(80),
  shortName: z.string().trim().min(1).max(40),
  walletType: z.enum(walletTypes),
  institution: optText(80),
  isSpendable: checkbox,
  allowInLedger: checkbox,
  creditLimit: optMoney,
  marketValue: optMoney,
  marketValueOn: z.preprocess(blankToUndef, isoDate.optional()),
  color: hexColor,
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const aliasSchema = z.object({ targetId: id, alias: z.string().trim().min(1).max(120) });
export const removeAliasSchema = z.object({ alias: z.string().trim().min(1) });
export const idSchema = z.object({ id });
export const mergeSchema = z
  .object({ fromId: id, intoId: id })
  .refine((v) => v.fromId !== v.intoId, {
    message: 'Pick a different target category',
    path: ['intoId'],
  });

// ---------------------------------------------------------------- planning
export const budgetSchema = z
  .object({
    id: optId,
    year,
    month: optMonth,
    target: z.string().regex(/^(category|group):\d+$/, 'Pick a category or group'),
    amount: money.refine((v) => v >= 0n, 'Budget cannot be negative'),
    note: optText(200),
  })
  .transform(({ target, ...rest }) => {
    const [kind, raw] = target.split(':');
    return {
      ...rest,
      categoryId: kind === 'category' ? Number(raw) : null,
      groupId: kind === 'group' ? Number(raw) : null,
    };
  });

export const copyBudgetsSchema = z.object({ fromYear: year, toYear: year });

export const subscriptionSchema = z.object({
  id: optId,
  service: z.string().trim().min(1).max(80),
  amount: money.refine((v) => v >= 0n, 'Price cannot be negative'),
  billingDay: z.coerce.number().int().min(1).max(31),
  walletId: optId,
  categoryId: optId,
  accountLabel: optText(80),
  active: checkbox,
});

export const markPaidSchema = z.object({
  id,
  txnDate: isoDate,
  walletId: id,
  amount: optMoney,
});

// ---------------------------------------------------------------- accounts & year
export const openingSchema = z.object({
  walletId: id,
  year,
  openingBalance: money,
  note: optText(200),
});
export const yearSchema = z.object({ year });

export const reconcileSchema = z.object({
  walletId: id,
  reconciledOn: isoDate,
  statementAvailable: money.refine((v) => v >= 0n, 'Available credit cannot be negative'),
  note: optText(300),
  confirm: checkbox,
});

export const reconcileWalletSchema = z.object({
  walletId: id,
  reconciledOn: isoDate,
  realBalance: money,
  note: optText(300),
  confirm: checkbox,
});

export const archiveWalletSchema = z
  .object({
    id,
    resolution: z.enum(['move', 'writeOff']).optional(),
    moveToWalletId: optId,
  })
  .refine((value) => value.resolution !== 'move' || !!value.moveToWalletId, {
    message: 'Choose the wallet receiving this balance',
    path: ['moveToWalletId'],
  });

// ---------------------------------------------------------------- auth
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
  next: z.string().optional(),
});
