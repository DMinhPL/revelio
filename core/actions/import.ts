'use server';

import { z } from 'zod';
import { createAction, ActionError } from './_create-action';
import { parseWorkbook } from '@/core/import/parse';
import { commit, ImportError, preview, sha256, stage, undo } from '@/core/import/engine';
import type { Decision } from '@/core/import/types';

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload → parse in memory (file not stored) → stage rows → dry-run preview. No ledger writes. */
export const previewImport = createAction(
  z.object({
    file: z.instanceof(File, { message: 'Choose an .xlsx file' }),
    mode: z.enum(['merge', 'replace_months']).default('merge'),
    year: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(2000).max(2100).optional(),
    ),
  }),
  async ({ file, mode, year }, { tx }) => {
    if (!file.name.toLowerCase().endsWith('.xlsx'))
      throw new ActionError('Only .xlsx workbooks are supported');
    if (file.size > MAX_BYTES) throw new ActionError('File is larger than 5 MB');
    const buf = new Uint8Array(await file.arrayBuffer());
    let parsed;
    try {
      parsed = await parseWorkbook(buf);
    } catch (e) {
      throw new ActionError(`Could not read the workbook: ${(e as Error).message}`);
    }
    const y = year ?? parsed.year;
    if (!y) throw new ActionError('Could not detect the year: pick it in the form');
    if (!parsed.rows.length)
      throw new ActionError('No transactions found (expected sheets named like "📅 Jan")');
    const batchId = await stage(tx, {
      fileName: file.name,
      sha: sha256(buf),
      parsed,
      year: y,
      mode,
    });
    await preview(tx, batchId);
    return { batchId };
  },
  { message: 'Preview ready', revalidate: false },
);

/** Map unknown wallet/category names to existing ones, then refresh the preview. */
export const resolveImport = createAction(
  z.object({
    batchId: z.coerce.number().int().positive(),
    walletLabels: z.array(z.string()).default([]),
    walletIds: z.array(z.string()).default([]),
    categoryLabels: z.array(z.string()).default([]),
    categoryIds: z.array(z.string()).default([]),
  }),
  async (input, { tx }) => {
    const wallets: Record<string, number> = {};
    input.walletLabels.forEach((l, i) => {
      const id = Number(input.walletIds[i]);
      if (id) wallets[l] = id;
    });
    const categories: Record<string, number> = {};
    input.categoryLabels.forEach((l, i) => {
      const id = Number(input.categoryIds[i]);
      if (id) categories[l] = id;
    });
    const state = await preview(tx, input.batchId, { wallets, categories });
    return {
      batchId: input.batchId,
      unknown: state.unknownWallets.length + state.unknownCategories.length,
    };
  },
  { message: 'Preview refreshed', revalidate: false },
);

export const commitImport = createAction(
  z.object({
    batchId: z.coerce.number().int().positive(),
    keys: z.array(z.string()).default([]),
    choices: z.array(z.enum(['accept', 'adjust', ''])).default([]),
    reasons: z.array(z.string()).default([]),
    voidStale: z.preprocess((v) => v === 'on', z.boolean()),
  }),
  async (input, { tx }) => {
    const decisions: Record<string, Decision> = {};
    input.keys.forEach((k, i) => {
      const choice = input.choices[i];
      if (choice) decisions[k] = { choice, reason: input.reasons[i] || undefined };
    });
    try {
      return await commit(tx, input.batchId, decisions, { voidStale: input.voidStale });
    } catch (e) {
      if (e instanceof ImportError) throw new ActionError(e.message);
      throw e;
    }
  },
  {
    message: (r) =>
      `Imported: ${r.new} new, ${r.updated} updated, ${r.adjustments} reconciliation adjustment(s)`,
  },
);

export const undoImport = createAction(
  z.object({ batchId: z.coerce.number().int().positive() }),
  async ({ batchId }, { tx }) => {
    try {
      return { voided: await undo(tx, batchId) };
    } catch (e) {
      if (e instanceof ImportError) throw new ActionError(e.message);
      throw e;
    }
  },
  { message: (r) => `Batch undone — ${r.voided} rows voided` },
);
