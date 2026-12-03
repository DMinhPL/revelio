import { describe, expect, it } from 'vitest';
import {
  cardAvailable,
  cardDueSoon,
  cardOutstanding,
  netWorth,
  savingsRate,
  walletBalance,
} from '@/core/domain/calc';

/** Deterministic PRNG so property tests are reproducible. */
function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
}

describe('formula contract (plan §6.6)', () => {
  it('card status follows the sheet formulas', () => {
    const out = cardOutstanding(0n, [{ amount: -7_081_766n }]);
    expect(out).toBe(7_081_766n);
    expect(cardAvailable(40_000_000n, out)).toBe(32_918_234n);
    expect(cardOutstanding(0n, [{ amount: 500n }])).toBe(0n); // MAX(…, 0)
    expect(cardAvailable(40_000_000n, 50_000_000n)).toBe(0n);
    expect(cardDueSoon(1_000n, 1_500n)).toBe(0n);
  });

  it('net worth = wallets − card debt (golden value)', () => {
    const wallets = [
      1_787_000n,
      7_010_963n,
      28_500_000n,
      8_214_017n,
      283_156n,
      9_905_624n,
      75_354_484n,
    ];
    expect(netWorth(wallets, [7_081_766n, 0n])).toBe(123_973_478n);
  });

  it('savings rate', () => {
    expect(savingsRate(0n, 10n)).toBeNull();
    expect(savingsRate(10_000_000n, 7_500_000n)).toBe(25);
  });

  it('property: balance = opening + Σin − Σout, and add+remove is a no-op', () => {
    const r = rng(42);
    for (let run = 0; run < 200; run++) {
      const opening = BigInt(Math.floor(r() * 1e8));
      const txs = Array.from({ length: Math.floor(r() * 50) }, () => ({
        amount: BigInt(Math.floor((r() - 0.6) * 1e7)) || 1n,
      }));
      const ins = txs.filter((t) => t.amount > 0n).reduce((s, t) => s + t.amount, 0n);
      const outs = txs.filter((t) => t.amount < 0n).reduce((s, t) => s - t.amount, 0n);
      expect(walletBalance(opening, txs)).toBe(opening + ins - outs);
      const extra = { amount: BigInt(Math.floor(r() * 1e6)) + 1n };
      expect(walletBalance(opening, [...txs, extra]) - extra.amount).toBe(
        walletBalance(opening, txs),
      );
    }
  });
});
