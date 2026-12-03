/**
 * Normalization (plan §7): alias mapping, type inference, transfer pairing,
 * idempotency keys. Pure — the catalog is passed in.
 */
import { createHash, randomUUID } from 'node:crypto';
import { isoDate } from '@/core/domain/dates';
import type { ParsedRow, RawCard, RawOpening } from './types';

export type CatWallet = {
  id: number;
  code: string;
  name: string;
  short_name: string;
  wallet_type: string;
  credit_limit: string | null;
};
export type CatCategory = {
  id: number;
  code: string;
  name: string;
  name_vi: string | null;
  default_type: string;
  flow: string;
};
export type Catalog = {
  wallets: CatWallet[];
  walletAliases: { alias: string; wallet_id: number }[];
  categories: CatCategory[];
  categoryAliases: { alias: string; category_id: number }[];
};
export type Resolutions = { wallets: Record<string, number>; categories: Record<string, number> };

export type TxnType = 'expense' | 'income' | 'transfer' | 'card_payment' | 'adjustment';

export type PlannedTxn = {
  importRowId: number | null;
  key: string;
  txnDate: string;
  seq: number;
  description: string;
  note: string | null;
  walletId: number;
  walletCode: string;
  categoryId: number | null;
  amount: bigint;
  txnType: TxnType;
  pairKey: string | null; // both legs of a planned transfer share it
};

export type Plan = {
  txns: PlannedTxn[];
  openings: { walletId: number; amount: bigint; label: string }[];
  walletChecks: {
    walletId: number;
    code: string;
    label: string;
    sheetBalance: bigint;
    hints: string[];
  }[];
  cardChecks: {
    walletId: number;
    code: string;
    label: string;
    limit: bigint | null;
    outstanding: bigint | null;
    hints: string[];
  }[];
  unknownWallets: string[];
  unknownCategories: string[];
  warnings: string[];
  skippedRowIds: number[];
};

export type StagedRow = ParsedRow & { id: number | null };

export const norm = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

export function makeResolver(cat: Catalog, res: Resolutions) {
  const wallets = new Map<string, CatWallet>();
  const byId = new Map(cat.wallets.map((w) => [w.id, w]));
  for (const w of cat.wallets)
    for (const k of [w.name, w.code, w.short_name]) wallets.set(norm(k), w);
  for (const a of cat.walletAliases) {
    const w = byId.get(a.wallet_id);
    if (w) wallets.set(norm(a.alias), w);
  }
  for (const [label, id] of Object.entries(res.wallets)) {
    const w = byId.get(id);
    if (w) wallets.set(norm(label), w);
  }

  const cats = new Map<string, CatCategory>();
  const catById = new Map(cat.categories.map((c) => [c.id, c]));
  for (const c of cat.categories)
    for (const k of [c.name, c.code, c.name_vi ?? '']) if (k) cats.set(norm(k), c);
  for (const a of cat.categoryAliases) {
    const c = catById.get(a.category_id);
    if (c) cats.set(norm(a.alias), c);
  }
  for (const [label, id] of Object.entries(res.categories)) {
    const c = catById.get(id);
    if (c) cats.set(norm(label), c);
  }
  const byCode = new Map(cat.categories.map((c) => [c.code, c]));

  return {
    wallet: (label: string) => wallets.get(norm(label)) ?? null,
    category: (label: string) => cats.get(norm(label)) ?? null,
    categoryByCode: (code: string) => byCode.get(code) ?? null,
  };
}

export function importKey(parts: (string | number)[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 32);
}

const dayNumber = (iso: string) =>
  Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) /
  86_400_000;

type Norm = PlannedTxn & { walletType: string; cat: CatCategory | null };

export function buildPlan(rows: StagedRow[], cat: Catalog, res: Resolutions, year: number): Plan {
  const r = makeResolver(cat, res);
  const unknownWallets = new Set<string>();
  const unknownCategories = new Set<string>();
  const warnings: string[] = [];
  const skippedRowIds: number[] = [];
  const norms: Norm[] = [];
  const openings: Plan['openings'] = [];
  const walletChecks: Plan['walletChecks'] = [];
  const cardChecks: Plan['cardChecks'] = [];
  const keyCount = new Map<string, number>();
  const uniqueKey = (k: string) => {
    const n = keyCount.get(k) ?? 0;
    keyCount.set(k, n + 1);
    return n === 0 ? k : `${k}:${n}`;
  };

  for (const row of rows) {
    const raw = row.raw;
    if (raw.kind === 'txn') {
      if (Number(raw.date.slice(0, 4)) !== year) {
        warnings.push(`${row.sheet} row ${row.row}: date ${raw.date} is not in ${year}, skipped`);
        if (row.id) skippedRowIds.push(row.id);
        continue;
      }
      const w = raw.payment ? r.wallet(raw.payment) : null;
      if (!w) {
        unknownWallets.add(raw.payment || '(empty payment)');
        if (row.id) skippedRowIds.push(row.id);
        continue;
      }
      const c = raw.category ? r.category(raw.category) : null;
      if (raw.category && !c) {
        unknownCategories.add(raw.category);
        if (row.id) skippedRowIds.push(row.id);
        continue;
      }
      const amount = BigInt(raw.amount);
      const day = Number(raw.date.slice(8, 10));
      const key = uniqueKey(
        importKey([year, raw.month, day, raw.seq, w.code, raw.amount, norm(raw.description)]),
      );
      norms.push({
        importRowId: row.id,
        key,
        txnDate: raw.date,
        seq: raw.seq,
        description: raw.description,
        note: raw.note ?? null,
        walletId: w.id,
        walletCode: w.code,
        walletType: w.wallet_type,
        categoryId: c?.id ?? null,
        cat: c,
        amount,
        txnType: 'expense',
        pairKey: null,
      });
    } else if (raw.kind === 'income') {
      const w = r.wallet(raw.label);
      if (!w) {
        unknownWallets.add(raw.label);
        if (row.id) skippedRowIds.push(row.id);
        continue;
      }
      const amount = BigInt(raw.amount);
      if (amount <= 0n) {
        warnings.push(
          `${row.sheet}: income ${raw.label} ${raw.month}/${year} is not positive, skipped`,
        );
        continue;
      }
      const c = r.categoryByCode(/freelance/i.test(raw.note ?? '') ? 'freelance' : 'salary');
      norms.push({
        importRowId: row.id,
        key: `inc:${year}:${raw.month}:${w.code}`,
        txnDate: isoDate(year, raw.month, 1),
        seq: 0,
        description: raw.note ? `Income — ${raw.note}` : `Income received — ${w.short_name}`,
        note: raw.note ?? null,
        walletId: w.id,
        walletCode: w.code,
        walletType: w.wallet_type,
        categoryId: c?.id ?? null,
        cat: c,
        amount,
        txnType: 'income',
        pairKey: null,
      });
    } else if (raw.kind === 'opening') {
      const w = r.wallet((raw as RawOpening).label);
      if (!w) {
        unknownWallets.add(raw.label);
        continue;
      }
      openings.push({ walletId: w.id, amount: BigInt(raw.opening), label: raw.label });
      if (raw.sheetBalance !== null) {
        walletChecks.push({
          walletId: w.id,
          code: w.code,
          label: w.short_name,
          sheetBalance: BigInt(raw.sheetBalance),
          hints: raw.hints,
        });
      }
    } else if (raw.kind === 'card') {
      const w = r.wallet((raw as RawCard).label);
      if (!w) {
        unknownWallets.add(raw.label);
        continue;
      }
      cardChecks.push({
        walletId: w.id,
        code: w.code,
        label: w.short_name,
        limit: raw.limit === null ? null : BigInt(raw.limit),
        outstanding: raw.outstanding === null ? null : BigInt(raw.outstanding),
        hints: raw.hints,
      });
    }
  }

  const typed = inferTypes(norms, r, warnings);
  return {
    txns: typed,
    openings,
    walletChecks,
    cardChecks,
    unknownWallets: [...unknownWallets].sort(),
    unknownCategories: [...unknownCategories].sort(),
    warnings,
    skippedRowIds,
  };
}

/**
 * Type inference + transfer pairing.
 * - Transfer candidates: category of type transfer (Savings, Investment, Emergency Fund,
 *   Credit Card Refill), category "Credit", or a positive uncategorised row on a card.
 * - A negative candidate pairs with a positive one of the same amount on another wallet
 *   within 7 days (closest date wins) → transfer, or card_payment if a card is involved.
 * - Unpaired transfer legs become adjustments noted "Unpaired …" so they don't count
 *   as spending; the Transfers page lets you pair or reclassify them.
 */
export function inferTypes(
  rows: Norm[],
  r: ReturnType<typeof makeResolver>,
  warnings: string[],
): PlannedTxn[] {
  const isCandidate = (x: Norm) =>
    x.txnType !== 'income' &&
    (x.cat?.default_type === 'transfer' ||
      x.cat?.code === 'credit' ||
      (x.walletType === 'credit_card' && x.amount > 0n && !x.cat));

  const cands = rows
    .filter(isCandidate)
    .sort((a, b) => a.txnDate.localeCompare(b.txnDate) || a.seq - b.seq);
  const paired = new Set<Norm>();
  for (const n of cands) {
    if (n.amount >= 0n || paired.has(n)) continue;
    let best: Norm | null = null;
    let bestDist = Infinity;
    for (const p of cands) {
      if (p.amount <= 0n || paired.has(p) || p.amount !== -n.amount || p.walletId === n.walletId)
        continue;
      const dist = Math.abs(dayNumber(p.txnDate) - dayNumber(n.txnDate));
      if (dist <= 7 && dist < bestDist) {
        best = p;
        bestDist = dist;
      }
    }
    if (best) {
      paired.add(n).add(best);
      const type: TxnType =
        n.walletType === 'credit_card' || best.walletType === 'credit_card'
          ? 'card_payment'
          : 'transfer';
      const pairKey = randomUUID();
      n.txnType = best.txnType = type;
      n.pairKey = best.pairKey = pairKey;
    }
  }

  let refunds = 0;
  let uncategorised = 0;
  for (const x of rows) {
    if (paired.has(x) || x.txnType === 'income') continue;
    const transferLike =
      x.cat?.default_type === 'transfer' ||
      (x.walletType === 'credit_card' && x.amount > 0n && !x.cat);
    if (transferLike) {
      x.txnType = 'adjustment';
      const what = x.cat ? x.cat.name : 'card payment';
      x.note = `Unpaired ${what} leg from import${x.note ? ` — ${x.note}` : ''}`;
      continue;
    }
    if (!x.cat) {
      uncategorised++;
      const fallback = r.categoryByCode(x.amount < 0n ? 'ambiguous' : 'other_income');
      x.cat = fallback;
      x.categoryId = fallback?.id ?? null;
      x.txnType = x.amount < 0n ? 'expense' : 'income';
      continue;
    }
    if (x.cat.default_type === 'income') {
      x.txnType = 'income';
    } else {
      x.txnType = 'expense';
      if (x.amount > 0n) refunds++;
    }
  }
  if (refunds)
    warnings.push(
      `${refunds} positive rows on expense categories were kept as refunds (they reduce spending)`,
    );
  if (uncategorised)
    warnings.push(
      `${uncategorised} rows had no category: expenses → "Ambiguous cost", income → "Other Income"`,
    );

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return rows.map(({ walletType, cat, ...t }) => t);
}
