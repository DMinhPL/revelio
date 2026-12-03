'use client';

import clsx from 'clsx';
import { formatMoneyTyping, formatMoneyValue } from '@/core/domain/money';

type Props = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'defaultValue' | 'value' | 'type'
> & {
  defaultValue?: string | number | bigint | null;
};

/** Characters that carry meaning (not the grouping commas): the caret is kept after the same count. */
const significant = (s: string) => s.replace(/,/g, '').length;

function caretAfter(formatted: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] !== ',') seen++;
    if (seen === count) return i + 1;
  }
  return formatted.length;
}

/**
 * Money field that groups thousands with commas as you type ("332000" → "332,000").
 * Shorthand such as "35k" or "1.2m" is left as typed and expanded on blur. Uncontrolled,
 * so form.reset() and defaultValue keep working; the server parses every accepted form.
 */
export function MoneyInput({ defaultValue, className, onInput, onBlur, ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode={rest.inputMode ?? 'numeric'}
      autoComplete={rest.autoComplete ?? 'off'}
      className={clsx('money-input', className, 'num')}
      defaultValue={formatMoneyValue(defaultValue)}
      onInput={(e) => {
        const el = e.currentTarget;
        const before = el.value;
        const next = formatMoneyTyping(before);
        if (next !== before) {
          const keep = significant(before.slice(0, el.selectionStart ?? before.length));
          el.value = next;
          const pos = caretAfter(next, keep);
          el.setSelectionRange(pos, pos);
        }
        onInput?.(e);
      }}
      onBlur={(e) => {
        const el = e.currentTarget;
        const next = formatMoneyValue(el.value.trim());
        if (el.value.trim() !== '' && next !== el.value) el.value = next;
        onBlur?.(e);
      }}
    />
  );
}
