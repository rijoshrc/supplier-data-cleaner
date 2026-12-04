/**
 * CSV data mutation tests: take the sample file, apply one deliberate change ("mutation") to the
 * data, and check the pipeline reacts exactly as it should.
 *
 * - Breaking mutations (blank a field, corrupt a value, duplicate a row...) must flag the mutated
 *   row with the right issue code, leave every other row unchanged, and never drop a row.
 * - Cosmetic mutations (padding, letter case, thousands separators, other date formats...) must not
 *   change any normalized value or any flag.
 * - File-level mutations (line endings, BOM, quoting, column order, blank lines...) must not change
 *   any result except line numbers.
 */
import { describe, expect, it } from 'vitest';
import type { NormalizedOrder } from '../../src/types.js';
import { summarizeOrders } from '../../src/services/summary.js';
import {
  checkInvariants,
  clone,
  codes,
  HEADER,
  run,
  runGrid,
  SAMPLE_GRID,
  toCsv,
  values,
  withCell,
  type Grid,
} from './csvTestKit.js';

const baseline = runGrid(SAMPLE_GRID);

/** Clean rows in the sample that mutations target: [grid row, order ID]. */
const CLEAN_TARGETS = [
  [2, '1002'],
  [9, '1008'],
] as const;

/** Everything about the result except line numbers, in order: for comparing two runs. */
function fingerprint(orders: NormalizedOrder[]) {
  return orders.map((order) => ({ ...values(order), codes: codes(order) }));
}

/** Same as fingerprint but ignoring row order. */
function fingerprintSet(orders: NormalizedOrder[]) {
  return fingerprint(orders).map((entry) => JSON.stringify(entry)).sort();
}

function expectOtherRowsUnchanged(result: NormalizedOrder[], mutatedIndex: number) {
  result.forEach((order, index) => {
    if (index === mutatedIndex) return;
    expect({ ...values(order), codes: codes(order) }).toEqual({
      ...values(baseline[index]!),
      codes: codes(baseline[index]!),
    });
  });
}

describe('baseline', () => {
  it('the sample has three clean rows to mutate', () => {
    expect(baseline.filter((order) => order.issues.length === 0).map((order) => order.order_id)).toEqual([
      '1001',
      '1002',
      '1008',
    ]);
    checkInvariants(baseline);
  });
});

describe('breaking field mutations are flagged with the right issue', () => {
  const BREAKING: [column: (typeof HEADER)[number], value: string, code: string][] = [
    ['order_id', '', 'MISSING_ORDER_ID'],
    ['order_id', '   ', 'MISSING_ORDER_ID'],
    ['supplier', '', 'MISSING_SUPPLIER'],
    ['supplier', ' \t ', 'MISSING_SUPPLIER'],
    ['order_date', '', 'MISSING_DATE'],
    ['order_date', '2026-02-30', 'INVALID_DATE'],
    ['order_date', '31/04/2026', 'INVALID_DATE'],
    ['order_date', '11/31/2026', 'INVALID_DATE'],
    ['order_date', '2026/11/02', 'INVALID_DATE'],
    ['order_date', '2026-11', 'INVALID_DATE'],
    ['order_date', 'tomorrow', 'INVALID_DATE'],
    ['amount', '', 'MISSING_AMOUNT'],
    ['amount', 'abc', 'INVALID_AMOUNT'],
    ['amount', '1,5', 'INVALID_AMOUNT'],
    ['amount', '12.3.4', 'INVALID_AMOUNT'],
    ['amount', '$5', 'INVALID_AMOUNT'],
    ['amount', '5 INR', 'INVALID_AMOUNT'],
    ['amount', '-1', 'NEGATIVE_AMOUNT'],
    ['amount', '-0.01', 'NEGATIVE_AMOUNT'],
    ['currency', '', 'MISSING_CURRENCY'],
    ['currency', 'GBP', 'INVALID_CURRENCY'],
    ['currency', '₹', 'INVALID_CURRENCY'],
    ['currency', 'IN', 'INVALID_CURRENCY'],
    ['status', '', 'MISSING_STATUS'],
    ['status', 'lost', 'INVALID_STATUS'],
    ['status', 'canceled', 'INVALID_STATUS'],
  ];

  for (const [row, orderId] of CLEAN_TARGETS) {
    describe(`order ${orderId}`, () => {
      it.each(BREAKING)('%s = %j → %s', (column, value, code) => {
        const result = runGrid(withCell(SAMPLE_GRID, row, column, value));
        const mutated = result[row - 1]!;

        expect(result).toHaveLength(baseline.length);
        expect(codes(mutated)).toEqual([code]);
        expect(mutated.raw[column]).toBe(value);
        expectOtherRowsUnchanged(result, row - 1);
        checkInvariants(result);
      });
    });
  }
});

describe('cosmetic field mutations change nothing', () => {
  /** Ways to rewrite a value that must normalize to the same thing. */
  const COSMETIC: Record<(typeof HEADER)[number], ((value: string) => string)[]> = {
    order_id: [(v) => ` ${v} `, (v) => `\t${v}`],
    supplier: [(v) => v.toUpperCase(), (v) => v.toLowerCase(), (v) => `  ${v.replace(' ', '   ')}  `],
    order_date: [
      (v) => v.split('-').reverse().join('/'), // 2026-11-08 → 08/11/2026
      (v) => v.split('-').reverse().join('-'), // → 08-11-2026
      (v) => v.split('-').reverse().join('.'), // → 08.11.2026
      (v) => v.replace(/-0/g, '-'), // 2026-11-08 → 2026-11-8
      (v) => ` ${v} `,
    ],
    amount: [
      (v) => ` ${v} `,
      (v) => `0${v}`,
      (v) => v.replace(/^(\d+)(\d{3})/, '$1,$2'), // 1500 → 1,500
    ],
    currency: [(v) => v.toLowerCase(), (v) => ` ${v} `, (v) => v[0] + v.slice(1).toLowerCase()],
    status: [(v) => v.toUpperCase(), (v) => v.toLowerCase(), (v) => ` ${v}\t`],
  };

  const cases = CLEAN_TARGETS.flatMap(([row, orderId]) =>
    HEADER.flatMap((column) =>
      COSMETIC[column].map((rewrite, index) => {
        const original = SAMPLE_GRID[row]![HEADER.indexOf(column)]!;
        return [orderId, column, index, original, rewrite(original), row] as const;
      }),
    ),
  );

  it.each(cases)('order %s: %s rewrite #%i %j → %j', (_id, column, _index, _original, rewritten, row) => {
    const result = runGrid(withCell(SAMPLE_GRID, row, column, rewritten));
    expect(fingerprint(result)).toEqual(fingerprint(baseline));
    expect(result[row - 1]!.raw[column]).toBe(rewritten);
    expect(summarizeOrders(result)).toEqual(summarizeOrders(baseline));
  });
});

describe('breaking row mutations', () => {
  it.each(SAMPLE_GRID.slice(1).map((_, index) => index + 1))('duplicating row %i flags only the copy', (row) => {
    const grid = clone(SAMPLE_GRID);
    grid.push([...grid[row]!]);
    const result = runGrid(grid);
    const copy = result.at(-1)!;

    expect(result).toHaveLength(baseline.length + 1);
    // The copy keeps the original's own issues and is flagged as a duplicate exactly once
    // (row 7 is already a duplicate of row 1, so its copy is too).
    const ownIssues = codes(baseline[row - 1]!).filter((code) => code !== 'DUPLICATE_ROW');
    expect(codes(copy)).toEqual([...ownIssues, 'DUPLICATE_ROW']);
    expect(fingerprint(result.slice(0, -1))).toEqual(fingerprint(baseline));
    checkInvariants(result);
  });

  it('a cosmetically different copy of a clean row is still a duplicate', () => {
    const grid = clone(SAMPLE_GRID);
    grid.push(['1008', ' INITECH ', '08/11/2026', '0999.99', 'eur', 'shipped']);
    expect(codes(runGrid(grid).at(-1)!)).toEqual(['DUPLICATE_ROW']);
  });

  it.each([
    ['amount', '1000'],
    ['order_date', '2026-11-09'],
    ['supplier', 'Globex'],
    ['status', 'delivered'],
    ['currency', 'USD'],
  ] as const)('reusing order ID 1008 with a different %s flags DUPLICATE_ORDER_ID', (column, value) => {
    const grid = clone(SAMPLE_GRID);
    grid.push([...grid[9]!]);
    grid[grid.length - 1]![HEADER.indexOf(column)] = value;
    const result = runGrid(grid);
    expect(codes(result.at(-1)!)).toEqual(['DUPLICATE_ORDER_ID']);
    expect(codes(result[8]!)).toEqual([]);
  });

  it.each(SAMPLE_GRID.slice(1).map((_, index) => index + 1))('removing the last cell of row %i flags it', (row) => {
    const grid = clone(SAMPLE_GRID);
    grid[row]!.pop();
    const result = runGrid(grid);
    expect(codes(result[row - 1]!)).toContain('COLUMN_COUNT_MISMATCH');
    expect(codes(result[row - 1]!)).toContain('MISSING_STATUS');
    expect(result).toHaveLength(baseline.length);
    checkInvariants(result);
  });

  it.each(SAMPLE_GRID.slice(1).map((_, index) => index + 1))('adding a cell to row %i flags it and keeps the cell', (row) => {
    const grid = clone(SAMPLE_GRID);
    grid[row]!.push('surprise');
    const result = runGrid(grid);
    expect(codes(result[row - 1]!)).toEqual(['COLUMN_COUNT_MISMATCH', ...codes(baseline[row - 1]!)]);
    expect(result[row - 1]!.extraCells).toEqual(['surprise']);
    checkInvariants(result);
  });

  it.each(SAMPLE_GRID.slice(2, 7).map((_, index) => index + 2))('deleting row %i leaves the other rows as they were', (row) => {
    const grid = clone(SAMPLE_GRID);
    grid.splice(row, 1);
    const result = runGrid(grid);
    const expected = [...baseline];
    expected.splice(row - 1, 1);
    expect(fingerprint(result)).toEqual(fingerprint(expected));
  });

  it('deleting the first 1001 makes its later copy the clean one', () => {
    const grid = clone(SAMPLE_GRID);
    grid.splice(1, 1);
    const copy = runGrid(grid).find((order) => order.order_id === '1001')!;
    expect(codes(copy)).toEqual([]);
  });
});

describe('file-level mutations change nothing but line numbers', () => {
  const sampleCsv = toCsv(SAMPLE_GRID);

  const sameResults: [name: string, csvText: string][] = [
    ['Windows line endings', toCsv(SAMPLE_GRID, { eol: '\r\n' })],
    ['old Mac line endings', toCsv(SAMPLE_GRID, { eol: '\r' })],
    ['a trailing newline', `${sampleCsv}\n`],
    ['a UTF-8 byte order mark', `﻿${sampleCsv}`],
    ['every cell quoted', toCsv(SAMPLE_GRID, { alwaysQuote: true })],
    ['an upper-case, padded header', sampleCsv.replace(/^.*\n/, `${HEADER.map((h) => ` ${h.toUpperCase()} `).join(',')}\n`)],
  ];

  it.each(sameResults)('%s', (_name, csvText) => {
    const result = run(csvText);
    expect(fingerprint(result)).toEqual(fingerprint(baseline));
    expect(result.map((order) => order.line)).toEqual(baseline.map((order) => order.line));
  });

  it('blank lines shift line numbers but change nothing else', () => {
    const result = run(sampleCsv.replace(/\n/g, '\n\n'));
    expect(fingerprint(result)).toEqual(fingerprint(baseline));
    expect(result.map((order) => order.line)).toEqual(baseline.map((order) => order.line * 2 - 1));
  });

  it.each([
    ['reversed', [5, 4, 3, 2, 1, 0]],
    ['rotated', [3, 4, 5, 0, 1, 2]],
    ['swapped pairs', [1, 0, 3, 2, 5, 4]],
  ])('columns %s', (_name, order) => {
    const grid = SAMPLE_GRID.map((row) => order.map((index) => row[index]!));
    expect(fingerprint(runGrid(grid))).toEqual(fingerprint(baseline));
  });

  it('an extra column is carried along without changing any flag', () => {
    const grid = SAMPLE_GRID.map((row, index) => [...row, index === 0 ? 'notes' : `note ${index}`]);
    const result = runGrid(grid);
    expect(fingerprint(result)).toEqual(fingerprint(baseline));
    expect(result.map((order) => order.extraFields)).toEqual(
      baseline.map((_, index) => ({ notes: `note ${index + 1}` })),
    );
  });

  it('reversing the row order gives the same rows and flags', () => {
    const grid = [SAMPLE_GRID[0]!, ...SAMPLE_GRID.slice(1).reverse()];
    const result = runGrid(grid);
    expect(fingerprintSet(result)).toEqual(fingerprintSet(baseline));
    expect(summarizeOrders(result)).toEqual(summarizeOrders(baseline));
  });

  it('a file of only the clean rows, normalized, comes back identical and all clean', () => {
    const clean = baseline.filter((order) => order.issues.length === 0);
    const grid: Grid = [
      HEADER,
      ...clean.map((order) => HEADER.map((column) => String(values(order)[column]))),
    ];
    const result = runGrid(grid);
    expect(result.every((order) => order.issues.length === 0)).toBe(true);
    expect(result.map(values)).toEqual(clean.map(values));
  });
});
