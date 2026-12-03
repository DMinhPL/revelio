/**
 * Reference implementation of the formula contract (plan §6.6).
 * NOT a second source of balances: the app reads balances from the SQL
 * functions in 02_formulas.sql. These functions exist so unit/property tests
 * can pin the expected behaviour of the sheet formulas.
 */
export type CalcTx = { amount: bigint };

export const walletBalance = (opening: bigint, txs: CalcTx[]) =>
  txs.reduce((s, t) => s + t.amount, opening);

export const cardOutstanding = (correction: bigint, txs: CalcTx[]) => {
  const charges = txs.filter((t) => t.amount < 0n).reduce((s, t) => s - t.amount, 0n);
  const payments = txs.filter((t) => t.amount > 0n).reduce((s, t) => s + t.amount, 0n);
  const v = correction + charges - payments;
  return v > 0n ? v : 0n; // MAX(…, 0)
};

export const cardAvailable = (limit: bigint, outstanding: bigint) => {
  const v = limit - outstanding;
  return v < 0n ? 0n : v > limit ? limit : v; // MAX(0, MIN(limit, limit − out))
};

export const cardDueSoon = (outstanding: bigint, chargesThisMonth: bigint) => {
  const v = outstanding - chargesThisMonth;
  return v > 0n ? v : 0n;
};

export const netWorth = (walletBalances: bigint[], cardOutstandings: bigint[]) =>
  walletBalances.reduce((a, b) => a + b, 0n) - cardOutstandings.reduce((a, b) => a + b, 0n);

/** (income − spending) / income, null when there is no income. */
export const savingsRate = (income: bigint, spending: bigint): number | null =>
  income === 0n ? null : Number(((income - spending) * 1000n) / income) / 10;
