import { describe, expect, it } from 'vitest';
import { parseOrdersCsv } from '../../../src/csv/loadOrders.js';
import {
  flagDuplicates,
  isClean,
  normalizeOrder,
  validateOrders,
} from '../../../src/validate/validateOrders.js';
import { issueCodes, normalizedOrder, rawRecord, rawRecords, SAMPLE_CSV } from '../../helpers.js';

describe('normalizeOrder', () => {
  it('normalizes every field of a messy but valid row and reports no issues', () => {
    const order = normalizeOrder(
      rawRecord({
        order_id: ' 1002 ',
        supplier: ' acme corp ',
        order_date: '02/11/2026',
        amount: '1,500',
        currency: 'inr',
        status: 'Delivered',
      }, 3),
    );
    expect(order).toEqual({
      line: 3,
      order_id: '1002',
      supplier: 'Acme Corp',
      order_date: '2026-11-02',
      amount: 1500,
      currency: 'INR',
      status: 'delivered',
      raw: {
        order_id: ' 1002 ',
        supplier: ' acme corp ',
        order_date: '02/11/2026',
        amount: '1,500',
        currency: 'inr',
        status: 'Delivered',
      },
      issues: [],
    });
  });

  it('always keeps the original values in raw, even for bad fields', () => {
    const order = normalizeOrder(rawRecord({ amount: 'abc', order_date: '2026-13-45' }));
    expect(order.amount).toBeNull();
    expect(order.order_date).toBeNull();
    expect(order.raw.amount).toBe('abc');
    expect(order.raw.order_date).toBe('2026-13-45');
  });

  it.each([
    [{ order_id: '' }, 'order_id', 'MISSING_ORDER_ID'],
    [{ supplier: '' }, 'supplier', 'MISSING_SUPPLIER'],
    [{ order_date: '' }, 'order_date', 'MISSING_DATE'],
    [{ order_date: '2026-13-45' }, 'order_date', 'INVALID_DATE'],
    [{ amount: '' }, 'amount', 'MISSING_AMOUNT'],
    [{ amount: 'abc' }, 'amount', 'INVALID_AMOUNT'],
    [{ amount: '-200' }, 'amount', 'NEGATIVE_AMOUNT'],
    [{ currency: '' }, 'currency', 'MISSING_CURRENCY'],
    [{ currency: 'GBP' }, 'currency', 'INVALID_CURRENCY'],
    [{ status: '' }, 'status', 'MISSING_STATUS'],
    [{ status: 'unknown' }, 'status', 'INVALID_STATUS'],
  ] as const)('flags %j as %s / %s', (overrides, field, code) => {
    const order = normalizeOrder(rawRecord(overrides));
    expect(order.issues).toHaveLength(1);
    expect(order.issues[0]).toMatchObject({ field, code });
    expect(order.issues[0]!.message).toEqual(expect.any(String));
  });

  it('keeps a negative amount as a number while flagging it', () => {
    const order = normalizeOrder(rawRecord({ amount: '-200' }));
    expect(order.amount).toBe(-200);
  });

  it('collects every issue on a row, in column order', () => {
    const order = normalizeOrder(
      rawRecord({ order_id: '', supplier: '', order_date: 'x', amount: 'abc', currency: 'XYZ', status: 'lost' }),
    );
    expect(order.issues.map((issue) => issue.code)).toEqual([
      'MISSING_ORDER_ID',
      'MISSING_SUPPLIER',
      'INVALID_DATE',
      'INVALID_AMOUNT',
      'INVALID_CURRENCY',
      'INVALID_STATUS',
    ]);
  });

  it('flags a row with too few cells, as well as the fields it is missing', () => {
    const order = normalizeOrder({
      ...rawRecord({ order_date: '', amount: '', currency: '', status: '' }),
      cellCount: 2,
    });
    expect(order.issues.map((issue) => issue.code)).toEqual([
      'COLUMN_COUNT_MISMATCH',
      'MISSING_DATE',
      'MISSING_AMOUNT',
      'MISSING_CURRENCY',
      'MISSING_STATUS',
    ]);
    expect(order.issues[0]).toEqual({
      field: 'row',
      code: 'COLUMN_COUNT_MISMATCH',
      message: 'Row has 2 cells but the header has 6',
    });
  });

  it('flags a row with too many cells and keeps the extra cells', () => {
    const order = normalizeOrder({ ...rawRecord(), cellCount: 7, extraCells: ['EXTRA'] });
    expect(order.issues.map((issue) => issue.code)).toEqual(['COLUMN_COUNT_MISMATCH']);
    expect(order.extraCells).toEqual(['EXTRA']);
  });

  it('leaves extraCells and extraFields out when there are none', () => {
    const order = normalizeOrder(rawRecord());
    expect(order).not.toHaveProperty('extraCells');
    expect(order).not.toHaveProperty('extraFields');
  });

  it('carries extra named columns through without flagging the row', () => {
    const order = normalizeOrder({ ...rawRecord(), extraFields: { notes: 'rush' } });
    expect(order.extraFields).toEqual({ notes: 'rush' });
    expect(order.issues).toEqual([]);
  });
});

describe('flagDuplicates', () => {
  it('flags an exact repeat as DUPLICATE_ROW and leaves the first one clean', () => {
    const orders = flagDuplicates(rawRecords({}, {}).map(normalizeOrder));
    expect(issueCodes(orders)).toEqual([[], ['DUPLICATE_ROW']]);
    expect(orders[1]!.issues[0]).toEqual({
      field: 'row',
      code: 'DUPLICATE_ROW',
      message: 'Duplicate of the row on line 2',
    });
  });

  it('treats rows that only differ in formatting as duplicates', () => {
    const orders = validateOrders(
      rawRecords(
        { supplier: 'Acme Corp', order_date: '2026-11-02', amount: '1500', currency: 'INR', status: 'delivered' },
        { supplier: ' ACME corp ', order_date: '02/11/2026', amount: '1,500', currency: 'inr', status: 'Delivered' },
      ),
    );
    expect(issueCodes(orders)).toEqual([[], ['DUPLICATE_ROW']]);
  });

  it('flags every repeat after the first, pointing each at the first', () => {
    const orders = validateOrders(rawRecords({}, {}, {}));
    expect(issueCodes(orders)).toEqual([[], ['DUPLICATE_ROW'], ['DUPLICATE_ROW']]);
    expect(orders[2]!.issues[0]!.message).toBe('Duplicate of the row on line 2');
  });

  it('flags a reused order ID with different details as DUPLICATE_ORDER_ID', () => {
    const orders = validateOrders(rawRecords({ amount: '100' }, { amount: '200' }));
    expect(issueCodes(orders)).toEqual([[], ['DUPLICATE_ORDER_ID']]);
    expect(orders[1]!.issues[0]).toEqual({
      field: 'order_id',
      code: 'DUPLICATE_ORDER_ID',
      message: 'Order ID 1 is already used on line 2 with different details',
    });
  });

  it('points DUPLICATE_ORDER_ID at the first use of the ID', () => {
    const orders = validateOrders(rawRecords({ amount: '1' }, { amount: '2' }, { amount: '3' }));
    expect(orders[2]!.issues[0]!.message).toContain('line 2');
  });

  it('prefers DUPLICATE_ROW when a row repeats one that itself reused an ID', () => {
    const orders = validateOrders(rawRecords({ amount: '1' }, { amount: '2' }, { amount: '2' }));
    expect(issueCodes(orders)).toEqual([[], ['DUPLICATE_ORDER_ID'], ['DUPLICATE_ROW']]);
    expect(orders[2]!.issues[0]!.message).toBe('Duplicate of the row on line 3');
  });

  it('does not flag different orders with different IDs', () => {
    const orders = validateOrders(rawRecords({ order_id: '1' }, { order_id: '2' }));
    expect(issueCodes(orders)).toEqual([[], []]);
  });

  it('does not treat rows with the same details but different IDs as duplicates', () => {
    const orders = validateOrders(rawRecords({ order_id: '1001' }, { order_id: '1002' }));
    expect(issueCodes(orders)).toEqual([[], []]);
  });

  it('does not match two rows with missing order IDs by ID', () => {
    const orders = validateOrders(rawRecords({ order_id: '', amount: '1' }, { order_id: '', amount: '2' }));
    expect(issueCodes(orders)).toEqual([['MISSING_ORDER_ID'], ['MISSING_ORDER_ID']]);
  });

  it('still catches exact repeats of rows with missing order IDs', () => {
    const orders = validateOrders(rawRecords({ order_id: '' }, { order_id: '' }));
    expect(issueCodes(orders)).toEqual([['MISSING_ORDER_ID'], ['MISSING_ORDER_ID', 'DUPLICATE_ROW']]);
  });

  it('flags a repeat of a bad row as a duplicate on top of its own issues', () => {
    const orders = validateOrders(rawRecords({ amount: 'abc' }, { amount: 'abc' }));
    expect(issueCodes(orders)).toEqual([['INVALID_AMOUNT'], ['INVALID_AMOUNT', 'DUPLICATE_ROW']]);
  });

  it('compares unusable values by their cleaned text, ignoring case and spacing', () => {
    const orders = validateOrders(rawRecords({ amount: 'abc' }, { amount: ' ABC ' }));
    expect(issueCodes(orders)[1]).toEqual(['INVALID_AMOUNT', 'DUPLICATE_ROW']);
  });

  it('does not match rows whose different bad values both normalize to null', () => {
    const orders = validateOrders(rawRecords({ amount: 'abc' }, { amount: 'xyz' }));
    expect(issueCodes(orders)).toEqual([['INVALID_AMOUNT'], ['INVALID_AMOUNT', 'DUPLICATE_ORDER_ID']]);
  });

  it('returns the same array it was given, updated in place', () => {
    const orders = [normalizedOrder()];
    expect(flagDuplicates(orders)).toBe(orders);
  });

  it('handles an empty list', () => {
    expect(flagDuplicates([])).toEqual([]);
  });
});

describe('validateOrders', () => {
  it('flags the sample file exactly as expected', () => {
    const orders = validateOrders(parseOrdersCsv(SAMPLE_CSV));
    expect(orders.map((order) => [order.line, order.order_id, order.issues.map((issue) => issue.code)])).toEqual([
      [2, '1001', []],
      [3, '1002', []],
      [4, '1003', ['MISSING_DATE']],
      [5, '1004', ['INVALID_DATE']],
      [6, '1005', ['NEGATIVE_AMOUNT']],
      [7, '1006', ['MISSING_SUPPLIER']],
      [8, '1001', ['DUPLICATE_ROW']],
      [9, '1007', ['INVALID_AMOUNT', 'INVALID_STATUS']],
      [10, '1008', []],
    ]);
  });

  it('never drops a row', () => {
    const records = parseOrdersCsv(SAMPLE_CSV);
    expect(validateOrders(records)).toHaveLength(records.length);
  });

  it('handles no rows', () => {
    expect(validateOrders([])).toEqual([]);
  });
});

describe('isClean', () => {
  it('is true only for rows without issues', () => {
    expect(isClean(normalizedOrder())).toBe(true);
    expect(
      isClean(normalizedOrder({ issues: [{ field: 'amount', code: 'INVALID_AMOUNT', message: 'x' }] })),
    ).toBe(false);
  });
});
