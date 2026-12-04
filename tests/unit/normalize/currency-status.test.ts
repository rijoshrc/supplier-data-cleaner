import { describe, expect, it } from 'vitest';
import { normalizeCurrency, SUPPORTED_CURRENCIES } from '../../../src/normalize/currency.js';
import { normalizeStatus, ORDER_STATUSES } from '../../../src/normalize/status.js';

describe('normalizeCurrency', () => {
  it('supports exactly INR, USD and EUR', () => {
    expect(SUPPORTED_CURRENCIES).toEqual(['INR', 'USD', 'EUR']);
  });

  it.each([
    ['INR', 'INR'],
    ['inr', 'INR'], // from the sample file
    ['Usd', 'USD'],
    [' eur ', 'EUR'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeCurrency(input)).toEqual({ value: expected });
  });

  it.each(['', '  '])('reports %j as missing', (input) => {
    expect(normalizeCurrency(input)).toEqual({
      value: null,
      issue: { field: 'currency', code: 'MISSING_CURRENCY', message: 'Currency is missing' },
    });
  });

  it.each([
    ['GBP', 'GBP'],
    ['rupees', 'RUPEES'],
    ['₹', '₹'],
    ['IN R', 'IN R'],
  ])('rejects %j', (input, shown) => {
    expect(normalizeCurrency(input)).toEqual({
      value: null,
      issue: {
        field: 'currency',
        code: 'INVALID_CURRENCY',
        message: `'${shown}' is not a supported currency (INR, USD, EUR)`,
      },
    });
  });
});

describe('normalizeStatus', () => {
  it('knows exactly pending, shipped, delivered and cancelled', () => {
    expect(ORDER_STATUSES).toEqual(['pending', 'shipped', 'delivered', 'cancelled']);
  });

  it.each([
    ['delivered', 'delivered'],
    ['Delivered', 'delivered'], // from the sample file
    ['SHIPPED', 'shipped'], // from the sample file
    ['  pending ', 'pending'],
    ['Cancelled', 'cancelled'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeStatus(input)).toEqual({ value: expected });
  });

  it.each(['', ' '])('reports %j as missing', (input) => {
    expect(normalizeStatus(input)).toEqual({
      value: null,
      issue: { field: 'status', code: 'MISSING_STATUS', message: 'Status is missing' },
    });
  });

  it.each([
    ['unknown', 'unknown'], // from the sample file
    ['canceled', 'canceled'], // US spelling is not accepted
    ['In Transit', 'in transit'],
    ['returned', 'returned'],
  ])('rejects %j', (input, shown) => {
    expect(normalizeStatus(input)).toEqual({
      value: null,
      issue: {
        field: 'status',
        code: 'INVALID_STATUS',
        message: `'${shown}' is not a known status (pending, shipped, delivered, cancelled)`,
      },
    });
  });
});
