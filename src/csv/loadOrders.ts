import { readFile } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { ORDER_COLUMNS, type RawOrder, type RawOrderRecord } from '../types.js';

/** Thrown when the CSV cannot be used at all, e.g. a required column is missing from the header. */
export class CsvFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvFormatError';
  }
}

interface ParsedRecord {
  record: string[];
  info: { lines: number };
}

/**
 * Parses orders CSV text into raw rows. Values are kept exactly as written (no trimming or
 * conversion) so normalization can see and report the original. Columns are matched by header
 * name, so their order does not matter. Rows with too few cells get '' for the missing ones;
 * columns the header names beyond the required ones are kept in `extraFields`, and cells beyond
 * the header in `extraCells`. Nothing is dropped except blank lines.
 */
export function parseOrdersCsv(csvText: string): RawOrderRecord[] {
  // Use '\n' everywhere: csv-parse miscounts lines when a quoted value contains '\r\n', which
  // would throw off the line number of every later row.
  const [header, ...rows] = parse(csvText.replace(/\r\n?/g, '\n'), {
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    info: true,
    // csv-parse's sync typings don't model the { record, info } shape that `info: true` returns.
  }) as unknown as ParsedRecord[];

  if (!header) {
    throw new CsvFormatError('CSV is empty: expected a header row');
  }

  const names = header.record.map((name) => name.trim().toLowerCase());
  const missing = ORDER_COLUMNS.filter((column) => !names.includes(column));
  if (missing.length > 0) {
    throw new CsvFormatError(`CSV header is missing column(s): ${missing.join(', ')}`);
  }
  const columnIndex = Object.fromEntries(
    ORDER_COLUMNS.map((column) => [column, names.indexOf(column)]),
  ) as Record<(typeof ORDER_COLUMNS)[number], number>;
  const otherColumns = names
    .map((name, index) => ({ name, index }))
    .filter(({ name }) => !(ORDER_COLUMNS as readonly string[]).includes(name));

  return rows.map(({ record, info }) => {
    const extraFields = Object.fromEntries(
      otherColumns.map(({ name, index }) => [name, record[index] ?? '']),
    );
    return {
      line: startLine(record, info.lines),
      raw: Object.fromEntries(
        ORDER_COLUMNS.map((column) => [column, record[columnIndex[column]] ?? '']),
      ) as RawOrder,
      cellCount: record.length,
      expectedCellCount: names.length,
      extraCells: record.slice(names.length),
      ...(otherColumns.length > 0 ? { extraFields } : {}),
    };
  });
}

/**
 * csv-parse reports the line a record ends on. A quoted value can span several lines, so the
 * record starts that many line breaks earlier.
 */
function startLine(record: string[], endLine: number): number {
  const breaksInside = record.reduce((count, cell) => count + (cell.match(/\n/g)?.length ?? 0), 0);
  return endLine - breaksInside;
}

/** Reads and parses an orders CSV file. */
export async function loadOrdersFromFile(filePath: string): Promise<RawOrderRecord[]> {
  const csvText = await readFile(filePath, 'utf8');
  return parseOrdersCsv(csvText);
}
