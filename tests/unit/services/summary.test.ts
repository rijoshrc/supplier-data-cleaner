import { describe, expect, it } from 'vitest';
import { parseOrdersCsv } from '../../../src/csv/loadOrders.js';
import { summarizeOrders } from '../../../src/services/summary.js';
import { validateOrders } from '../../../src/validate/validateOrders.js';
import { normalizedOrder, SAMPLE_CSV } from '../../helpers.js';

const flaggedIssue = { field: 'amount', code: 'INVALID_AMOUNT', message: 'x' } as const;

describe('summarizeOrders', () => {
  it('summarizes the sample file', () => {
    expect(summarizeOrders(validateOrders(parseOrdersCsv(SAMPLE_CSV)))).toEqual({
      rows: { total: 9, clean: 3, flagged: 6 },
      byStatus: {
        delivered: { count: 2, totals: { INR: 2700.5 } },
        shipped: { count: 1, totals: { EUR: 999.99 } },
      },
      bySupplier: {
        'Acme Corp': { count: 2, totals: { INR: 2700.5 } },
        Initech: { count: 1, totals: { EUR: 999.99 } },
      },
      issuesByCode: {
        MISSING_DATE: 1,
        INVALID_DATE: 1,
        NEGATIVE_AMOUNT: 1,
        MISSING_SUPPLIER: 1,
        DUPLICATE_ROW: 1,
        INVALID_AMOUNT: 1,
        INVALID_STATUS: 1,
      },
    });
  });

  it('returns empty groups for no orders', () => {
    expect(summarizeOrders([])).toEqual({
      rows: { total: 0, clean: 0, flagged: 0 },
      byStatus: {},
      bySupplier: {},
      issuesByCode: {},
    });
  });

  it('leaves flagged rows out of the totals', () => {
    const summary = summarizeOrders([
      normalizedOrder({ amount: 100 }),
      normalizedOrder({ amount: 5000, issues: [flaggedIssue] }),
    ]);
    expect(summary.byStatus).toEqual({ pending: { count: 1, totals: { INR: 100 } } });
    expect(summary.bySupplier).toEqual({ 'Acme Corp': { count: 1, totals: { INR: 100 } } });
    expect(summary.rows).toEqual({ total: 2, clean: 1, flagged: 1 });
  });

  it('keeps a separate total for each currency instead of adding them together', () => {
    const summary = summarizeOrders([
      normalizedOrder({ amount: 100, currency: 'INR' }),
      normalizedOrder({ amount: 10, currency: 'USD' }),
      normalizedOrder({ amount: 50, currency: 'INR' }),
      normalizedOrder({ amount: 5, currency: 'EUR' }),
    ]);
    expect(summary.byStatus.pending).toEqual({ count: 4, totals: { EUR: 5, INR: 150, USD: 10 } });
  });

  it('groups by status and by supplier independently', () => {
    const summary = summarizeOrders([
      normalizedOrder({ supplier: 'Acme Corp', status: 'pending', amount: 1 }),
      normalizedOrder({ supplier: 'Acme Corp', status: 'shipped', amount: 2 }),
      normalizedOrder({ supplier: 'Globex', status: 'shipped', amount: 4 }),
    ]);
    expect(summary.byStatus).toEqual({
      pending: { count: 1, totals: { INR: 1 } },
      shipped: { count: 2, totals: { INR: 6 } },
    });
    expect(summary.bySupplier).toEqual({
      'Acme Corp': { count: 2, totals: { INR: 3 } },
      Globex: { count: 1, totals: { INR: 4 } },
    });
  });

  it('adds amounts without floating-point drift', () => {
    const summary = summarizeOrders([
      normalizedOrder({ amount: 0.1 }),
      normalizedOrder({ amount: 0.2 }),
      normalizedOrder({ amount: 1200.5 }),
      normalizedOrder({ amount: 999.99 }),
    ]);
    expect(summary.byStatus.pending!.totals.INR).toBe(2200.79);
    expect(summarizeOrders([normalizedOrder({ amount: 0.1 }), normalizedOrder({ amount: 0.2 })]).byStatus.pending!
      .totals.INR).toBe(0.3);
  });

  it('rounds amounts with more than two decimals to the cent', () => {
    const summary = summarizeOrders([normalizedOrder({ amount: 1.006 }), normalizedOrder({ amount: 2.334 })]);
    expect(summary.byStatus.pending!.totals.INR).toBe(3.34);
  });

  it('counts a zero amount as an order with a zero total', () => {
    expect(summarizeOrders([normalizedOrder({ amount: 0 })]).byStatus.pending).toEqual({
      count: 1,
      totals: { INR: 0 },
    });
  });

  it('lists groups and currencies alphabetically', () => {
    // Input deliberately out of order, so the test fails if sorting is removed.
    const summary = summarizeOrders([
      normalizedOrder({ supplier: 'Zeta', status: 'shipped', currency: 'USD' }),
      normalizedOrder({ supplier: 'Alpha', status: 'cancelled', currency: 'USD' }),
      normalizedOrder({ supplier: 'Mid', status: 'delivered', currency: 'INR' }),
      normalizedOrder({ supplier: 'Alpha', status: 'cancelled', currency: 'INR' }),
      normalizedOrder({ supplier: 'Alpha', status: 'cancelled', currency: 'EUR' }),
    ]);
    expect(Object.keys(summary.bySupplier)).toEqual(['Alpha', 'Mid', 'Zeta']);
    expect(Object.keys(summary.byStatus)).toEqual(['cancelled', 'delivered', 'shipped']);
    expect(Object.keys(summary.bySupplier.Alpha!.totals)).toEqual(['EUR', 'INR', 'USD']);
  });

  it('counts each issue code once per flagged row, even if repeated on the row', () => {
    const summary = summarizeOrders([
      normalizedOrder({ issues: [flaggedIssue, flaggedIssue] }),
      normalizedOrder({
        issues: [flaggedIssue, { field: 'status', code: 'INVALID_STATUS', message: 'y' }],
      }),
    ]);
    expect(summary.issuesByCode).toEqual({ INVALID_AMOUNT: 2, INVALID_STATUS: 1 });
  });

  it('groups clean rows lacking a status or supplier under "unknown" (defensive)', () => {
    // Clean rows always have every field; this guards against hand-built data.
    const summary = summarizeOrders([normalizedOrder({ status: null, supplier: null })]);
    expect(summary.byStatus).toEqual({ unknown: { count: 1, totals: { INR: 100 } } });
    expect(summary.bySupplier).toEqual({ unknown: { count: 1, totals: { INR: 100 } } });
  });

  it('counts but does not total clean rows lacking an amount or currency (defensive)', () => {
    const summary = summarizeOrders([
      normalizedOrder({ amount: null }),
      normalizedOrder({ currency: null }),
    ]);
    expect(summary.byStatus.pending).toEqual({ count: 2, totals: {} });
  });
});
