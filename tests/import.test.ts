import { describe, expect, it } from 'vitest';
import { cleanNote, formulaConstants, parseWorkbook } from '@/core/import/parse';
import { buildPlan, type Catalog, type StagedRow } from '@/core/import/normalize';
import { buildSampleWorkbook } from './fixtures/workbook';

const catalog: Catalog = {
  wallets: [
    {
      id: 1,
      code: 'cash',
      name: 'Cash',
      short_name: 'Cash',
      wallet_type: 'cash',
      credit_limit: null,
    },
    {
      id: 2,
      code: 'vcb',
      name: 'Banking (Vietcombank)',
      short_name: 'Vietcombank',
      wallet_type: 'bank',
      credit_limit: null,
    },
    {
      id: 3,
      code: 'vcb_saving',
      name: 'Banking (VCB - Saving)',
      short_name: 'VCB Saving',
      wallet_type: 'savings',
      credit_limit: null,
    },
    {
      id: 4,
      code: 'scb',
      name: 'Banking (Sacombank)',
      short_name: 'Sacombank',
      wallet_type: 'bank',
      credit_limit: null,
    },
    {
      id: 5,
      code: 'momo',
      name: 'Momo',
      short_name: 'Momo',
      wallet_type: 'ewallet',
      credit_limit: null,
    },
    {
      id: 6,
      code: 'momo_saving',
      name: 'Momo (Saving)',
      short_name: 'Momo Saving',
      wallet_type: 'savings',
      credit_limit: null,
    },
    {
      id: 7,
      code: 'fund_cert',
      name: 'Fund Certificates',
      short_name: 'Fund Cert.',
      wallet_type: 'investment',
      credit_limit: null,
    },
    {
      id: 8,
      code: 'cc_scb',
      name: 'Credit Card (Sacombank)',
      short_name: 'CC Sacombank',
      wallet_type: 'credit_card',
      credit_limit: '40000000',
    },
    {
      id: 9,
      code: 'cc_vib',
      name: 'Credit Card (VIB)',
      short_name: 'CC VIB',
      wallet_type: 'credit_card',
      credit_limit: '40000000',
    },
  ],
  walletAliases: [{ alias: 'cas', wallet_id: 1 }],
  categories: [
    {
      id: 1,
      code: 'coffee',
      name: 'Coffee & Drinks',
      name_vi: null,
      default_type: 'expense',
      flow: 'expense',
    },
    {
      id: 2,
      code: 'transport',
      name: 'Transport',
      name_vi: null,
      default_type: 'expense',
      flow: 'expense',
    },
    {
      id: 3,
      code: 'shopping',
      name: 'Shopping',
      name_vi: null,
      default_type: 'expense',
      flow: 'expense',
    },
    {
      id: 4,
      code: 'savings',
      name: 'Savings',
      name_vi: 'Tiết kiệm',
      default_type: 'transfer',
      flow: 'transfer',
    },
    {
      id: 5,
      code: 'ambiguous',
      name: 'Ambiguous cost',
      name_vi: null,
      default_type: 'expense',
      flow: 'expense',
    },
    {
      id: 6,
      code: 'salary',
      name: 'Salary',
      name_vi: null,
      default_type: 'income',
      flow: 'income',
    },
    {
      id: 7,
      code: 'freelance',
      name: 'Freelance',
      name_vi: null,
      default_type: 'income',
      flow: 'income',
    },
    {
      id: 8,
      code: 'other_income',
      name: 'Other Income',
      name_vi: null,
      default_type: 'income',
      flow: 'income',
    },
  ],
  categoryAliases: [{ alias: 'Ambigous cost', category_id: 5 }],
};

async function parsed() {
  return parseWorkbook(await buildSampleWorkbook());
}

describe('parseWorkbook', () => {
  it('reads year, day headers, transactions and skips Day Total rows', async () => {
    const wb = await parsed();
    expect(wb.year).toBe(2026);
    const txns = wb.rows.filter((r) => r.raw.kind === 'txn');
    expect(txns).toHaveLength(10);
    expect(txns.every((r) => r.raw.kind === 'txn' && !/total/i.test(r.raw.description))).toBe(true);
    const first = txns[0].raw;
    expect(first).toMatchObject({
      date: '2026-11-01',
      seq: 1,
      payment: 'Cash',
      amount: '-35000',
      category: 'Coffee & Drinks',
    });
    expect(first.kind === 'txn' && first.note).toBe('Ăn sinh nhật a Hải'); // author prefix and ===== removed
  });

  it('attaches stray I–N text as a note', async () => {
    const wb = await parsed();
    const row = wb.rows.find((r) => r.sheet === '📅 Nov' && r.row === 11)!;
    expect(row.raw.kind === 'txn' && row.raw.note).toContain('chuyển cho momo');
  });

  it('reads Budget Overview: openings, typed balances, hidden constants, income by source', async () => {
    const wb = await parsed();
    const openings = wb.rows.filter((r) => r.raw.kind === 'opening');
    expect(openings).toHaveLength(7);
    const momoSaving = openings.find(
      (r) => r.raw.kind === 'opening' && r.raw.label === 'Momo (Saving)',
    )!.raw;
    expect(momoSaving.kind === 'opening' && momoSaving.hints).toContain('+1,000,000');
    const vcbSaving = openings.find(
      (r) => r.raw.kind === 'opening' && r.raw.label === 'Banking (VCB - Saving)',
    )!.raw;
    expect(vcbSaving.kind === 'opening' && vcbSaving.hints.join()).toMatch(/typed/);
    const income = wb.rows.filter((r) => r.raw.kind === 'income');
    expect(
      income.map((r) => r.raw.kind === 'income' && [r.raw.label, r.raw.month, r.raw.amount]),
    ).toEqual([
      ['Banking (Vietcombank)', 11, '12000000'],
      ['Momo (Saving)', 11, '3000000'],
    ]);
  });
});

describe('buildPlan', () => {
  it('maps aliases, pairs transfers, keeps refunds, flags unknowns, is idempotent', async () => {
    const wb = await parsed();
    const staged: StagedRow[] = wb.rows.map((r, i) => ({ ...r, id: i + 1 }));
    const plan = buildPlan(staged, catalog, { wallets: {}, categories: {} }, 2026);

    expect(plan.unknownCategories).toEqual(['Mystery']);
    expect(plan.unknownWallets).toEqual([]);

    const byDesc = (d: string) => plan.txns.filter((t) => t.description === d);
    expect(byDesc('grab')[0].walletCode).toBe('cash'); // 'cas' alias

    const saving = byDesc('Mo tiet kiem momo');
    expect(saving.map((t) => t.txnType)).toEqual(['transfer', 'transfer']);
    expect(saving[0].pairKey).toBe(saving[1].pairKey);

    // same-wallet +/- pair must NOT become a transfer; held as unpaired adjustments
    expect(byDesc('nạp tiền momo').map((t) => t.txnType)).toEqual(['adjustment', 'adjustment']);
    expect(byDesc('nạp tiền momo')[0].note).toMatch(/^Unpaired/);

    expect(byDesc('hoàn tiền shopee')[0]).toMatchObject({ txnType: 'expense', amount: 200_000n });
    expect(byDesc('rút tiền')[0].categoryId).toBe(5); // 'Ambigous cost' alias

    const income = plan.txns.filter((t) => t.key.startsWith('inc:'));
    expect(income).toHaveLength(2);
    expect(income.every((t) => t.txnType === 'income' && t.categoryId === 6)).toBe(true);

    const again = buildPlan(staged, catalog, { wallets: {}, categories: {} }, 2026);
    expect(again.txns.map((t) => t.key)).toEqual(plan.txns.map((t) => t.key));
    expect(new Set(plan.txns.map((t) => t.key)).size).toBe(plan.txns.length);
  });

  it('applies resolutions for unknown names', async () => {
    const wb = await parsed();
    const staged: StagedRow[] = wb.rows.map((r, i) => ({ ...r, id: i + 1 }));
    const plan = buildPlan(staged, catalog, { wallets: {}, categories: { Mystery: 5 } }, 2026);
    expect(plan.unknownCategories).toEqual([]);
    expect(plan.txns.find((t) => t.description === 'thứ lạ')?.categoryId).toBe(5);
  });
});

describe('helpers', () => {
  it('finds hidden constants in formulas', () => {
    expect(formulaConstants('C11+D11-E11+1000000')).toEqual(['+1,000,000']);
    expect(formulaConstants('SUM(F14:F263)')).toEqual([]);
    expect(formulaConstants("C8+'📅 May'!G71+8214904")).toEqual(['+8,214,904']);
  });
  it('cleans comment authors and separators', () => {
    expect(cleanNote('Minh Pham:\n======\nrut tien tu VCB saving ve VCB')).toBe(
      'rut tien tu VCB saving ve VCB',
    );
  });
});
