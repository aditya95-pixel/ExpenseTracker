import { describe, it, expect } from 'vitest';
import { centsToInput, formatDate, formatMoney, parseAmountToCents } from './money';

describe('parseAmountToCents', () => {
  it('parses whole and decimal amounts exactly', () => {
    expect(parseAmountToCents('12')).toBe(1200);
    expect(parseAmountToCents('12.5')).toBe(1250);
    expect(parseAmountToCents('12.05')).toBe(1205);
    expect(parseAmountToCents('0.07')).toBe(7);
    expect(parseAmountToCents('1,234.56')).toBe(123456);
    expect(parseAmountToCents(' 99 ')).toBe(9900);
  });

  it('avoids float error (19.99 * 100 is 1998.9999999999998 in JS)', () => {
    expect(parseAmountToCents('19.99')).toBe(1999);
    expect(parseAmountToCents('1.15')).toBe(115);
  });

  it('rejects invalid, zero, negative and over-precise input', () => {
    for (const bad of ['', 'abc', '-5', '0', '0.00', '1.234', '1..2', '12abc', '1e3']) {
      expect(parseAmountToCents(bad), bad).toBeNull();
    }
  });
});

describe('formatting', () => {
  it('formats rupees, hiding .00', () => {
    expect(formatMoney(150000)).toBe('₹1,500');
    expect(formatMoney(1999)).toBe('₹19.99');
  });

  it('round-trips cents through the input representation', () => {
    expect(centsToInput(1250)).toBe('12.50');
    expect(centsToInput(1200)).toBe('12');
    expect(parseAmountToCents(centsToInput(1999))).toBe(1999);
  });

  it('formats UTC-midnight dates without shifting the day', () => {
    expect(formatDate('2026-03-01T00:00:00.000Z')).toBe('1 Mar 2026');
  });
});
