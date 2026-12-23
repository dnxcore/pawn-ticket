import { describe, expect, it } from 'vitest';
import { formatAmount, formatDollars, parseAmount } from './amount.ts';

describe('amounts', () => {
  it('parses what a person types, exactly', () => {
    expect(parseAmount('60')).toBe(600_000_000n);
    expect(parseAmount(' 0.0000001 ')).toBe(1n);
    expect(parseAmount('123456789.1234567')).toBe(1_234_567_891_234_567n);
  });
  it('refuses anything that is not a plain positive number', () => {
    for (const text of ['', '-1', '1e3', '1,000', '.5', '1.', '1.12345678', 'sixty']) {
      expect(parseAmount(text), text).toBeUndefined();
    }
  });
  it('prints them back', () => {
    expect(formatAmount(605_000_000n)).toBe('60.5');
    expect(formatAmount(12_345_670_000_000n)).toBe('1,234,567');
    expect(formatAmount(-1n)).toBe('-0.0000001');
    expect(formatDollars(605_000_000n)).toBe('$60.50');
    expect(formatDollars(-400_000_000n)).toBe('-$40');
  });
});
