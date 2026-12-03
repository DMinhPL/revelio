/**
 * Money is integer VND (bigint). It crosses the client/server boundary as a
 * string ("-1250000") and is parsed back to bigint on the server.
 */
export type MoneyLike = bigint | string | number | null | undefined;

export function toBig(v: MoneyLike): bigint {
  if (v === null || v === undefined || v === '') return 0n;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error(`Money must be an integer VND amount, got ${v}`);
    return BigInt(v);
  }
  return BigInt(v);
}

export const absBig = (v: bigint) => (v < 0n ? -v : v);
export const sumBig = (vs: MoneyLike[]) => vs.reduce<bigint>((s, v) => s + toBig(v), 0n);
export const maxBig = (a: bigint, b: bigint) => (a > b ? a : b);
export const minBig = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Parse what a person types into an amount field.
 *   "1250000" · "1.250.000" · "1,250,000" · "50k" · "1.2m" · "-35000" · "35.000 ₫"
 * Returns null for anything that isn't an exact integer VND amount
 * ("12.5" without a k/m suffix is rejected: no decimals in VND).
 */
export function parseMoneyInput(input: string): bigint | null {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/₫|đ|vnd/g, '');
  if (!s) return null;
  let negative = false;
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }

  let value: bigint;
  const suffix = /^(\d+)(?:[.,](\d+))?([km])$/.exec(s);
  if (suffix) {
    const [, whole, frac = '', unit] = suffix;
    const mult = unit === 'k' ? 1_000n : 1_000_000n;
    const scale = 10n ** BigInt(frac.length);
    const scaled = BigInt(whole + frac) * mult;
    if (scaled % scale !== 0n) return null;
    value = scaled / scale;
  } else if (/^\d+$/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s) || /^\d{1,3}(,\d{3})+$/.test(s)) {
    value = BigInt(s.replace(/[.,]/g, ''));
  } else {
    return null;
  }
  return negative ? -value : value;
}

/** Apply the sheet's sign rule: money out of the wallet is negative. */
export function signed(amount: bigint, direction: 'out' | 'in'): bigint {
  const a = absBig(amount);
  return direction === 'out' ? -a : a;
}

const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/**
 * Live formatting while typing in a money input: "332000" → "332,000", "-1234" → "-1,234".
 * Anything else (shorthand "35k", dotted "1.234.000", stray letters) is returned as typed,
 * so the user can finish it; formatMoneyValue tidies it on blur.
 */
export function formatMoneyTyping(raw: string): string {
  const m = /^([-−+]?)([\d,]*)$/.exec(raw.trim());
  if (!m) return raw;
  const digits = m[2].replace(/,/g, '').replace(/^0+(?=\d)/, '');
  return digits ? m[1] + groupThousands(digits) : m[1];
}

/** Final display of a money input: any accepted form ("35k", "1.234.000", 1234n) → "1,234,000"; unparseable text unchanged. */
export function formatMoneyValue(v: string | number | bigint | null | undefined): string {
  if (v === null || v === undefined) return '';
  const b = typeof v === 'bigint' ? v : parseMoneyInput(String(v));
  if (b === null) return String(v);
  return (b < 0n ? '-' : '') + groupThousands(String(absBig(b)));
}
