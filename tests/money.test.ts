import { describe, expect, it } from 'vitest';
import {
  formatMoneyTyping,
  formatMoneyValue,
  parseMoneyInput,
  signed,
  toBig,
} from '@/core/domain/money';
import { formatVnd } from '@/core/domain/format';
import { money } from '@/core/domain/schemas';

describe('parseMoneyInput', () => {
  it.each([
    ['1250000', 1_250_000n],
    ['1.250.000', 1_250_000n],
    ['1,250,000', 1_250_000n],
    ['35k', 35_000n],
    ['1.2m', 1_200_000n],
    ['1,5tr'.replace('tr', 'm'), 1_500_000n],
    ['-35000', -35_000n],
    ['35.000 ₫', 35_000n],
    ['+200000', 200_000n],
  ])('%s → %s', (input, expected) => expect(parseMoneyInput(input)).toBe(expected));

  it.each(['12.5', 'abc', '', '1.2345k', '1.23.4'])('rejects %s', (input) =>
    expect(parseMoneyInput(input)).toBeNull(),
  );
});

describe('money input formatting', () => {
  it.each([
    ['332000', '332,000'],
    ['20000', '20,000'],
    ['1234567', '1,234,567'],
    ['33,2000', '332,000'], // caret edits leave commas in odd places
    ['-1234', '-1,234'],
    ['007', '7'],
    ['', ''],
    ['-', '-'],
    ['35k', '35k'], // shorthand is left alone while typing
    ['1.234.000', '1.234.000'],
  ])('typing %s → %s', (input, expected) => expect(formatMoneyTyping(input)).toBe(expected));

  it.each([
    ['35k', '35,000'],
    ['1.2m', '1,200,000'],
    ['1.234.000', '1,234,000'],
    ['-35000', '-35,000'],
    [1234n, '1,234'],
    ['abc', 'abc'],
    [null, ''],
  ] as const)('value %s → %s', (input, expected) => expect(formatMoneyValue(input)).toBe(expected));
});

describe('money schema', () => {
  it('parses strings to bigint and rejects decimals', () => {
    expect(money.parse('35.000')).toBe(35_000n);
    expect(money.safeParse('12.5').success).toBe(false);
  });
});

describe('formatting', () => {
  it('uses vi-VN dots and a real minus', () => {
    expect(formatVnd(1234567n)).toBe('1.234.567 ₫');
    expect(formatVnd('-872400')).toBe('−872.400 ₫');
    expect(formatVnd(5000n, { sign: true })).toBe('+5.000 ₫');
  });
  it('signs by direction', () => {
    expect(signed(500n, 'out')).toBe(-500n);
    expect(signed(-500n, 'in')).toBe(500n);
  });
  it('refuses float money', () => {
    expect(() => toBig(1.5)).toThrow();
  });
});
