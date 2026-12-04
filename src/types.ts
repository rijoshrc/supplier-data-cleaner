/** Columns every orders CSV must have, in their expected order. */
export const ORDER_COLUMNS = [
  'order_id',
  'supplier',
  'order_date',
  'amount',
  'currency',
  'status',
] as const;

export type OrderColumn = (typeof ORDER_COLUMNS)[number];

/** A row exactly as read from the CSV: every value is the untouched source string. */
export type RawOrder = Record<OrderColumn, string>;

/** A raw row plus where it came from in the file. */
export interface RawOrderRecord {
  /** 1-based line number in the source file (the header is line 1). */
  line: number;
  raw: RawOrder;
  /** How many cells the row had, and how many the header has. They differ for malformed rows. */
  cellCount: number;
  expectedCellCount: number;
  /** Cells beyond the header's columns, kept so no data is dropped. Empty for well-formed rows. */
  extraCells: string[];
  /** Values of header columns other than the required ones (e.g. a 'notes' column). Absent when there are none. */
  extraFields?: Record<string, string>;
}

export type IssueCode =
  | 'COLUMN_COUNT_MISMATCH'
  | 'MISSING_ORDER_ID'
  | 'MISSING_SUPPLIER'
  | 'MISSING_DATE'
  | 'INVALID_DATE'
  | 'MISSING_AMOUNT'
  | 'INVALID_AMOUNT'
  | 'NEGATIVE_AMOUNT'
  | 'MISSING_CURRENCY'
  | 'INVALID_CURRENCY'
  | 'MISSING_STATUS'
  | 'INVALID_STATUS'
  | 'DUPLICATE_ROW'
  | 'DUPLICATE_ORDER_ID';

/** One problem found on a row. A row can have several. */
export interface Issue {
  /** The column the problem is in, or 'row' for whole-row problems such as duplicates. */
  field: OrderColumn | 'row';
  code: IssueCode;
  message: string;
}

/**
 * A row after normalization. Fields are null when the value was missing or could not be
 * normalized; the original value is always kept in `raw`, so nothing is dropped.
 */
export interface NormalizedOrder {
  line: number;
  order_id: string | null;
  supplier: string | null;
  /** ISO date, YYYY-MM-DD. */
  order_date: string | null;
  amount: number | null;
  /** Upper-case ISO currency code. */
  currency: string | null;
  /** Lower-case status. */
  status: string | null;
  raw: RawOrder;
  /** Present only when the row had more cells than the header. */
  extraCells?: string[];
  /** Present only when the CSV has columns beyond the required ones. */
  extraFields?: Record<string, string>;
  issues: Issue[];
}
