import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CsvFormatError, loadOrdersFromFile, parseOrdersCsv } from '../../../src/csv/loadOrders.js';

const HEADER = 'order_id,supplier,order_date,amount,currency,status';
const csv = (...lines: string[]) => lines.join('\n');

describe('parseOrdersCsv', () => {
  it('reads every row with its raw values untouched', () => {
    const rows = parseOrdersCsv(csv(HEADER, '1002, acme corp ,02/11/2026,"1,500",inr,Delivered'));
    expect(rows).toEqual([
      {
        line: 2,
        raw: {
          order_id: '1002',
          supplier: ' acme corp ',
          order_date: '02/11/2026',
          amount: '1,500',
          currency: 'inr',
          status: 'Delivered',
        },
        cellCount: 6,
        expectedCellCount: 6,
        extraCells: [],
      },
    ]);
  });

  it('numbers rows by their line in the file, header being line 1', () => {
    const rows = parseOrdersCsv(csv(HEADER, '1,A,2026-01-01,1,INR,pending', '2,B,2026-01-01,1,INR,pending'));
    expect(rows.map((row) => row.line)).toEqual([2, 3]);
  });

  it('skips blank lines but keeps line numbers accurate', () => {
    const rows = parseOrdersCsv(csv(HEADER, '1,A,2026-01-01,1,INR,pending', '', '2,B,2026-01-01,1,INR,pending', ''));
    expect(rows.map((row) => [row.line, row.raw.order_id])).toEqual([
      [2, '1'],
      [4, '2'],
    ]);
  });

  it('gives a row spanning several lines the line it starts on', () => {
    const rows = parseOrdersCsv(
      csv(HEADER, '1,"Acme\n\nCorp",2026-01-01,1,INR,pending', '', '2,B,2026-01-01,1,INR,pending'),
    );
    expect(rows.map((row) => row.line)).toEqual([2, 6]);
  });

  it('gives correct line numbers with CRLF endings and multi-line values', () => {
    const rows = parseOrdersCsv(
      `${HEADER}\r\n1,"Acme\r\nCorp",2026-01-01,1,INR,pending\r\n\r\n2,B,2026-01-01,1,INR,pending\r\n`,
    );
    expect(rows.map((row) => row.line)).toEqual([2, 5]);
    expect(rows[0]!.raw.supplier).toBe('Acme\nCorp');
  });

  it('handles old Mac (CR only) line endings', () => {
    const rows = parseOrdersCsv(`${HEADER}\r1,A,2026-01-01,1,INR,pending\r2,B,2026-01-01,1,INR,pending`);
    expect(rows.map((row) => [row.line, row.raw.order_id])).toEqual([
      [2, '1'],
      [3, '2'],
    ]);
  });

  it('handles Windows (CRLF) line endings', () => {
    const rows = parseOrdersCsv(`${HEADER}\r\n1,A,2026-01-01,1,INR,pending\r\n`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.raw.status).toBe('pending');
  });

  it('ignores a UTF-8 byte order mark before the header', () => {
    const rows = parseOrdersCsv(`﻿${HEADER}\n1,A,2026-01-01,1,INR,pending`);
    expect(rows[0]!.raw.order_id).toBe('1');
  });

  it('handles quoted values containing commas, quotes and newlines', () => {
    const rows = parseOrdersCsv(csv(HEADER, '1,"Smith, Jones & ""Co""",2026-01-01,"1,500",INR,pending'));
    expect(rows[0]!.raw.supplier).toBe('Smith, Jones & "Co"');
    expect(rows[0]!.raw.amount).toBe('1,500');

    const multiline = parseOrdersCsv(csv(HEADER, '1,"Acme\nCorp",2026-01-01,1,INR,pending'));
    expect(multiline[0]!.raw.supplier).toBe('Acme\nCorp');
  });

  it('matches columns by name, whatever their order, case or padding', () => {
    const rows = parseOrdersCsv(
      csv(' Status , CURRENCY,amount,order_date,supplier,Order_ID', 'pending,INR,10,2026-01-01,Acme,7'),
    );
    expect(rows[0]!.raw).toEqual({
      order_id: '7',
      supplier: 'Acme',
      order_date: '2026-01-01',
      amount: '10',
      currency: 'INR',
      status: 'pending',
    });
  });

  it('keeps short rows, filling missing cells with empty strings', () => {
    const [row] = parseOrdersCsv(csv(HEADER, '9,Short'));
    expect(row).toMatchObject({ cellCount: 2, expectedCellCount: 6, extraCells: [] });
    expect(row!.raw).toEqual({
      order_id: '9',
      supplier: 'Short',
      order_date: '',
      amount: '',
      currency: '',
      status: '',
    });
  });

  it('keeps cells beyond the header in extraCells', () => {
    const [row] = parseOrdersCsv(csv(HEADER, '10,A,2026-01-01,1,INR,pending,EXTRA,MORE'));
    expect(row).toMatchObject({ cellCount: 8, expectedCellCount: 6, extraCells: ['EXTRA', 'MORE'] });
    expect(row!.raw.status).toBe('pending');
  });

  it('keeps extra named columns in extraFields', () => {
    const [row] = parseOrdersCsv(csv(`${HEADER},Notes,buyer`, '1,A,2026-01-01,1,INR,pending,rush order,Priya'));
    expect(row).toMatchObject({
      cellCount: 8,
      expectedCellCount: 8,
      extraCells: [],
      extraFields: { notes: 'rush order', buyer: 'Priya' },
    });
  });

  it('gives empty extraFields values when a short row lacks them', () => {
    const [row] = parseOrdersCsv(csv(`${HEADER},notes`, '1,A,2026-01-01,1,INR,pending'));
    expect(row!.extraFields).toEqual({ notes: '' });
  });

  it('leaves extraFields out when the header has only the required columns', () => {
    const [row] = parseOrdersCsv(csv(HEADER, '1,A,2026-01-01,1,INR,pending'));
    expect(row).not.toHaveProperty('extraFields');
  });

  it('returns no rows for a header-only file', () => {
    expect(parseOrdersCsv(HEADER)).toEqual([]);
    expect(parseOrdersCsv(`${HEADER}\n\n`)).toEqual([]);
  });

  it.each(['', '\n\n', '﻿'])('rejects an empty file (%j)', (text) => {
    expect(() => parseOrdersCsv(text)).toThrow(new CsvFormatError('CSV is empty: expected a header row'));
  });

  it('rejects a header missing required columns, naming them', () => {
    expect(() => parseOrdersCsv('order_id,supplier\n1,A')).toThrow(
      'CSV header is missing column(s): order_date, amount, currency, status',
    );
    expect(() => parseOrdersCsv('order_id,supplier\n1,A')).toThrow(CsvFormatError);
  });

  it('rejects a file whose first line is data rather than a header', () => {
    expect(() => parseOrdersCsv('1001,Acme Corp,2026-11-02,1200.50,INR,delivered')).toThrow(CsvFormatError);
  });

  it('throws on CSV that cannot be parsed, such as an unclosed quote', () => {
    expect(() => parseOrdersCsv(csv(HEADER, '1,"Acme,2026-01-01,1,INR,pending'))).toThrow();
  });
});

describe('CsvFormatError', () => {
  it('is an Error with its own name', () => {
    const error = new CsvFormatError('bad');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('CsvFormatError');
    expect(error.message).toBe('bad');
  });
});

describe('loadOrdersFromFile', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'orders-test-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads and parses a CSV file', async () => {
    const file = path.join(dir, 'orders.csv');
    await writeFile(file, csv(HEADER, '1,A,2026-01-01,1,INR,pending'), 'utf8');
    const rows = await loadOrdersFromFile(file);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.raw.supplier).toBe('A');
  });

  it('loads the sample data file', async () => {
    const rows = await loadOrdersFromFile(path.resolve('data/orders.csv'));
    expect(rows).toHaveLength(9);
    expect(rows.map((row) => row.raw.order_id)).toEqual([
      '1001', '1002', '1003', '1004', '1005', '1006', '1001', '1007', '1008',
    ]);
  });

  it('rejects when the file does not exist', async () => {
    await expect(loadOrdersFromFile(path.join(dir, 'missing.csv'))).rejects.toThrow(/ENOENT/);
  });
});
