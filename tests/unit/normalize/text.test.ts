import { describe, expect, it } from 'vitest';
import { cleanText, normalizeOrderId, normalizeSupplier, toTitleCase } from '../../../src/normalize/text.js';

describe('cleanText', () => {
  it.each([
    ['  Acme Corp  ', 'Acme Corp'],
    ['Acme    Corp', 'Acme Corp'],
    ['\tAcme\n Corp\r\n', 'Acme Corp'],
    ['', ''],
    ['   ', ''],
  ])('cleans %j to %j', (input, expected) => {
    expect(cleanText(input)).toBe(expected);
  });

  it('treats undefined and null as empty', () => {
    expect(cleanText(undefined)).toBe('');
    expect(cleanText(null)).toBe('');
  });
});

describe('toTitleCase', () => {
  it.each([
    ['acme corp', 'Acme Corp'],
    ['ACME CORP', 'Acme Corp'],
    ['aCmE cOrP', 'Acme Corp'],
    ['johnson & johnson', 'Johnson & Johnson'],
    ['tata-steel', 'Tata-Steel'],
    ['a/b traders', 'A/B Traders'],
    ['acme (india)', 'Acme (India)'],
    ['st.john', 'St.John'],
    ['élan ltd', 'Élan Ltd'],
    ['3m company', '3m Company'],
    ['', ''],
    ['ßtrasse', 'ßtrasse'], // 'ß' upper-cases to 'SS': left alone
    ['ᾀ', 'ᾀ'], // upper-cases to two characters: left alone
    ['straße gmbh', 'Straße Gmbh'],
  ])('turns %j into %j', (input, expected) => {
    expect(toTitleCase(input)).toBe(expected);
  });

  it.each(['acme corp', 'ßtrasse', 'ᾀ', 'İstanbul ltd', 'ǆungla', 'ﬁrst co'])(
    'gives the same result when applied twice to %j',
    (input) => {
      const once = toTitleCase(input);
      expect(toTitleCase(once)).toBe(once);
    },
  );
});

describe('normalizeOrderId', () => {
  it('trims the ID', () => {
    expect(normalizeOrderId('  1001 ')).toEqual({ value: '1001' });
  });

  it('keeps non-numeric IDs as text', () => {
    expect(normalizeOrderId('PO-0042')).toEqual({ value: 'PO-0042' });
  });

  it.each(['', '   '])('reports a missing ID for %j', (input) => {
    expect(normalizeOrderId(input)).toEqual({
      value: null,
      issue: { field: 'order_id', code: 'MISSING_ORDER_ID', message: 'Order ID is missing' },
    });
  });
});

describe('normalizeSupplier', () => {
  it.each([
    ['Acme Corp', 'Acme Corp'],
    [' acme corp ', 'Acme Corp'],
    ['ACME   CORP', 'Acme Corp'],
  ])('canonicalizes %j to %j', (input, expected) => {
    expect(normalizeSupplier(input)).toEqual({ value: expected });
  });

  it.each(['', '  \t '])('reports a missing supplier for %j', (input) => {
    expect(normalizeSupplier(input)).toEqual({
      value: null,
      issue: { field: 'supplier', code: 'MISSING_SUPPLIER', message: 'Supplier is missing' },
    });
  });
});
