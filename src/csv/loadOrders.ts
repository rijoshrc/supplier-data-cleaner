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
  record: Record<string, string | undefined>;
  info: { lines: number };
}

/**
 * Parses orders CSV text into raw rows. Values are kept exactly as written (no trimming or
 * conversion) so normalization can see and report the original. Rows with too few or too many
 * cells are kept; missing cells become empty strings.
 */
export function parseOrdersCsv(csvText: string): RawOrderRecord[] {
  const parsed = parse(csvText, {
    bom: true,
    columns: (header: string[]) => {
      const names = header.map((name) => name.trim().toLowerCase());
      const missing = ORDER_COLUMNS.filter((column) => !names.includes(column));
      if (missing.length > 0) {
        throw new CsvFormatError(`CSV header is missing column(s): ${missing.join(', ')}`);
      }
      return names;
    },
    skip_empty_lines: true,
    relax_column_count: true,
    info: true,
  }) as ParsedRecord[];

  return parsed.map(({ record, info }) => ({
    line: info.lines,
    raw: Object.fromEntries(
      ORDER_COLUMNS.map((column) => [column, record[column] ?? '']),
    ) as RawOrder,
  }));
}

/** Reads and parses an orders CSV file. */
export async function loadOrdersFromFile(filePath: string): Promise<RawOrderRecord[]> {
  const csvText = await readFile(filePath, 'utf8');
  return parseOrdersCsv(csvText);
}
