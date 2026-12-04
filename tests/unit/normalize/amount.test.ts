import { describe, expect, it } from 'vitest';
import { normalizeAmount } from '../../../src/normalize/amount.js';

describe('normalizeAmount', () => {
  describe('valid amounts', () => {
    it.each([
      ['1200.50', 1200.5],
      ['1500', 1500],
      ['1,500', 1500], // from the sample file
      ['12,345.67', 12345.67],
      ['1,234,567', 1234567],
      ['0', 0],
      ['0.00', 0],
      ['999.99', 999.99],
      ['  800  ', 800],
      ['1 500', 1500], // spaces inside are ignored
      ['007', 7],
    ])('parses %j as %d', (input, expected) => {
      expect(normalizeAmount(input)).toEqual({ value: expected });
    });
  });

  describe('negative amounts', () => {
    it('keeps the value but reports it as negative', () => {
      expect(normalizeAmount('-200')).toEqual({
        value: -200,
        issue: { field: 'amount', code: 'NEGATIVE_AMOUNT', message: 'Amount -200 is negative' },
      });
    });

    it('handles negative amounts with thousands separators and decimals', () => {
      const result = normalizeAmount('-1,500.25');
      expect(result.value).toBe(-1500.25);
      expect(result.issue?.code).toBe('NEGATIVE_AMOUNT');
    });

    it.each(['-0', '-0.00', '-0,000'])('treats %j as a plain zero, not negative zero', (input) => {
      const result = normalizeAmount(input);
      expect(result.issue).toBeUndefined();
      expect(Object.is(result.value, 0)).toBe(true); // toBe(0) would also accept -0
    });
  });

  describe('missing amounts', () => {
    it.each(['', '   '])('reports %j as missing', (input) => {
      expect(normalizeAmount(input)).toEqual({
        value: null,
        issue: { field: 'amount', code: 'MISSING_AMOUNT', message: 'Amount is missing' },
      });
    });
  });

  describe('invalid amounts', () => {
    it.each([
      'abc', // from the sample file
      '1,5', // misplaced thousands separator
      '1,50,000', // Indian-style grouping is not accepted
      '15,00',
      ',500',
      '1.2.3',
      '1.',
      '.5',
      '+100',
      '1e3',
      '$100',
      '100 INR',
      '--5',
      'NaN',
      'Infinity',
    ])('rejects %j', (input) => {
      expect(normalizeAmount(input)).toEqual({
        value: null,
        issue: { field: 'amount', code: 'INVALID_AMOUNT', message: `'${input}' is not a valid amount` },
      });
    });
  });
});
