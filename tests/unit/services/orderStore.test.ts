import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseOrdersCsv } from '../../../src/csv/loadOrders.js';
import { OrderStore } from '../../../src/services/orderStore.js';
import { rawRecords, SAMPLE_CSV } from '../../helpers.js';

describe('OrderStore', () => {
  const store = new OrderStore(parseOrdersCsv(SAMPLE_CSV));

  it('keeps every row, in file order', () => {
    expect(store.all().map((order) => order.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('splits rows into clean and flagged with nothing lost or counted twice', () => {
    expect(store.clean().map((order) => order.line)).toEqual([2, 3, 10]);
    expect(store.flagged().map((order) => order.line)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(store.clean().length + store.flagged().length).toBe(store.all().length);
  });

  it('returns only issue-free rows from clean() and only issue rows from flagged()', () => {
    expect(store.clean().every((order) => order.issues.length === 0)).toBe(true);
    expect(store.flagged().every((order) => order.issues.length > 0)).toBe(true);
  });

  it('flags duplicates across the whole file when built', () => {
    const duplicate = store.all().find((order) => order.line === 8);
    expect(duplicate?.issues.map((issue) => issue.code)).toEqual(['DUPLICATE_ROW']);
  });

  it('works with no rows', () => {
    const empty = new OrderStore([]);
    expect(empty.all()).toEqual([]);
    expect(empty.clean()).toEqual([]);
    expect(empty.flagged()).toEqual([]);
  });

  it('handles a file where every row is clean', () => {
    const allClean = new OrderStore(rawRecords({ order_id: '1' }, { order_id: '2' }));
    expect(allClean.clean()).toHaveLength(2);
    expect(allClean.flagged()).toEqual([]);
  });

  describe('fromFile', () => {
    it('loads and validates the sample data file', async () => {
      const fromDisk = await OrderStore.fromFile(path.resolve('data/orders.csv'));
      expect(fromDisk.all()).toHaveLength(9);
      expect(fromDisk.clean().map((order) => order.order_id)).toEqual(['1001', '1002', '1008']);
    });

    it('rejects when the file is missing', async () => {
      await expect(OrderStore.fromFile(path.resolve('does-not-exist.csv'))).rejects.toThrow(/ENOENT/);
    });
  });
});
