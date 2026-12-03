/**
 * Dev loader: import a workbook from the command line through the same engine the UI uses.
 *   pnpm db:load <file.xlsx>                     preview only (nothing written to the ledger)
 *   pnpm db:load <file.xlsx> --commit            commit, accepting app values for every difference
 *   pnpm db:load <file.xlsx> --commit --match-sheet   commit, creating adjustments for every difference
 *   pnpm db:load --sample [--commit]            use the synthetic fixture workbook
 * Then: pnpm db:parity
 */
import './_env';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { TX_OPTIONS, closeDb, getDb, one, sql } from '../core/db/client';
import { parseWorkbook } from '../core/import/parse';
import { commit, preview, sha256, stage } from '../core/import/engine';
import type { Decision } from '../core/import/types';

async function main() {
  const args = process.argv.slice(2);
  const doCommit = args.includes('--commit');
  const matchSheet = args.includes('--match-sheet');
  const replace = args.includes('--replace');
  const file = args.find((a) => !a.startsWith('--'));
  let buf: Uint8Array;
  let name: string;
  if (args.includes('--sample')) {
    const { buildSampleWorkbook } = await import('../tests/fixtures/workbook');
    buf = await buildSampleWorkbook();
    name = 'sample.xlsx';
  } else {
    if (!file)
      throw new Error(
        'Usage: pnpm db:load <file.xlsx> [--commit] [--match-sheet] [--replace] | --sample',
      );
    buf = new Uint8Array(await readFile(file));
    name = path.basename(file);
  }

  const parsed = await parseWorkbook(buf);
  if (!parsed.year) throw new Error('Could not detect the year');
  console.log(
    `Parsed ${name}: year ${parsed.year}, ${parsed.rows.length} rows, ${parsed.warnings.length} warnings`,
  );
  for (const w of parsed.warnings.slice(0, 20)) console.log(`  ! ${w}`);

  // --map "Mystery=ambiguous" maps an unknown sheet name to a category (or wallet) code
  const maps = args.flatMap((a, i) => (a === '--map' && args[i + 1] ? [args[i + 1]] : []));

  const db = getDb();
  const result = await db.$transaction(async (tx) => {
    const batchId = await stage(tx, {
      fileName: name,
      sha: sha256(buf),
      parsed,
      year: parsed.year!,
      mode: replace ? 'replace_months' : 'merge',
    });
    const resolutions = {
      wallets: {} as Record<string, number>,
      categories: {} as Record<string, number>,
    };
    for (const m of maps) {
      const [label, code] = m.split('=');
      const c = await one<{ id: number }>(sql`SELECT id FROM categories WHERE code = ${code}`, tx);
      const w = c
        ? undefined
        : await one<{ id: number }>(sql`SELECT id FROM wallets WHERE code = ${code}`, tx);
      if (c) resolutions.categories[label] = c.id;
      else if (w) resolutions.wallets[label] = w.id;
      else throw new Error(`--map ${m}: no category or wallet with code "${code}"`);
    }
    const state = await preview(tx, batchId, resolutions);
    console.log(
      `Batch ${batchId}: new ${state.counts.new}, updated ${state.counts.updated}, unchanged ${state.counts.unchanged}, skipped ${state.counts.skipped}`,
    );
    if (state.unknownWallets.length)
      console.log(`  unknown wallets: ${state.unknownWallets.join(', ')}`);
    if (state.unknownCategories.length)
      console.log(`  unknown categories: ${state.unknownCategories.join(', ')}`);
    console.table(
      state.items.map((i) => ({
        item: i.label,
        sheet: i.sheet,
        app: i.app,
        diff: i.diff,
        hints: i.hints.join('; '),
      })),
    );
    if (!doCommit) return { batchId, committed: false };
    const decisions: Record<string, Decision> = {};
    for (const it of state.items)
      if (it.diff !== '0')
        decisions[it.key] = { choice: matchSheet ? 'adjust' : 'accept', reason: 'CLI load' };
    const r = await commit(tx, batchId, decisions);
    console.log(`Committed: ${r.new} new, ${r.updated} updated, ${r.adjustments} adjustments`);
    return { batchId, committed: true };
  }, TX_OPTIONS);
  if (!result.committed)
    console.log('Preview only (batch kept in status "preview"). Re-run with --commit to write.');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
