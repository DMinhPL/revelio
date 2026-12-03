import { toBig, type MoneyLike } from './money';

const nf = new Intl.NumberFormat('vi-VN');

/** 1.234.567 ₫ (dot thousands, like the design). Negative uses a real minus sign. */
export function formatVnd(v: MoneyLike, opts: { sign?: boolean; symbol?: boolean } = {}): string {
  const b = toBig(v);
  const body = nf.format(b < 0n ? -b : b);
  const prefix = b < 0n ? '−' : opts.sign && b > 0n ? '+' : '';
  return `${prefix}${body}${opts.symbol === false ? '' : ' ₫'}`;
}

/** Short form for chart axes: 1,2 tr · 850 k */
export function formatCompact(v: MoneyLike): string {
  const n = Number(toBig(v));
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1_000_000_000)
    return `${sign}${(abs / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  if (abs >= 1_000_000)
    return `${sign}${(abs / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  if (abs >= 1_000)
    return `${sign}${(abs / 1_000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} k`;
  return `${sign}${abs}`;
}

export function formatPct(v: number | string | null | undefined, digits = 0): string {
  if (v === null || v === undefined || v === '') return '—';
  return `${Number(v).toLocaleString('vi-VN', { maximumFractionDigits: digits })}%`;
}

const dateFmt = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayFmt = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** '2026-09-14' → '14 Sep 2026' */
export const formatDate = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));
/** '2026-09-14' → 'Monday 14 September' */
export const formatDayHeader = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00Z`));

export const TXN_TYPE_LABEL: Record<string, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  card_payment: 'Card payment',
  adjustment: 'Adjustment',
};

export const NATURE_LABEL: Record<string, string> = {
  essential: 'Essential · Thiết yếu',
  discretionary: 'Discretionary · Tùy ý',
  obligation: 'Obligation · Nghĩa vụ',
  saving: 'Saving · Tích lũy',
  other: 'Other · Khác',
};

export const WALLET_TYPE_LABEL: Record<string, string> = {
  cash: 'Cash',
  bank: 'Bank',
  ewallet: 'E-wallet',
  savings: 'Savings',
  investment: 'Investment',
  credit_card: 'Credit card',
};
