import { parseOrdersCsv } from '../../src/csv/loadOrders.js';
import { isValidCalendarDate } from '../../src/normalize/date.js';
import { ORDER_STATUSES } from '../../src/normalize/status.js';
import { SUPPORTED_CURRENCIES } from '../../src/normalize/currency.js';
import { summarizeOrders } from '../../src/services/summary.js';
import { ORDER_COLUMNS, type NormalizedOrder } from '../../src/types.js';
import { validateOrders } from '../../src/validate/validateOrders.js';

/** A CSV as a grid of cells: first row is the header. */
export type Grid = string[][];

export const HEADER = [...ORDER_COLUMNS];

/** The sample file from the brief, as cells. */
export const SAMPLE_GRID: Grid = [
  HEADER,
  ['1001', 'Acme Corp', '2026-11-02', '1200.50', 'INR', 'delivered'],
  ['1002', ' acme corp ', '02/11/2026', '1,500', 'inr', 'Delivered'],
  ['1003', 'Globex', '', '800', 'USD', 'pending'],
  ['1004', 'Initech', '2026-13-45', '450', 'INR', 'shipped'],
  ['1005', 'Globex', '2026-11-05', '-200', 'INR', 'cancelled'],
  ['1006', '', '2026-11-06', '300', 'INR', 'pending'],
  ['1001', 'Acme Corp', '2026-11-02', '1200.50', 'INR', 'delivered'],
  ['1007', 'Umbrella', '2026-11-07', 'abc', 'INR', 'unknown'],
  ['1008', 'Initech', '2026-11-08', '999.99', 'EUR', 'SHIPPED'],
];

/** Quotes a cell only when CSV needs it to (commas, quotes, line breaks). */
export function csvCell(value: string, alwaysQuote = false): string {
  return alwaysQuote || /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(grid: Grid, { eol = '\n', alwaysQuote = false } = {}): string {
  return grid.map((row) => row.map((cell) => csvCell(cell, alwaysQuote)).join(',')).join(eol);
}

export function clone(grid: Grid): Grid {
  return grid.map((row) => [...row]);
}

/** Runs the whole pipeline (parse, normalize, flag) on CSV text. */
export function run(csvText: string): NormalizedOrder[] {
  return validateOrders(parseOrdersCsv(csvText));
}

export function runGrid(grid: Grid): NormalizedOrder[] {
  return run(toCsv(grid));
}

export function codes(order: NormalizedOrder): string[] {
  return order.issues.map((issue) => issue.code);
}

/** Just the normalized values: what a consumer of /orders sees, minus the line number. */
export function values(order: NormalizedOrder) {
  const { order_id, supplier, order_date, amount, currency, status } = order;
  return { order_id, supplier, order_date, amount, currency, status };
}

/** A grid with one cell replaced. Row 1 is the first data row. */
export function withCell(grid: Grid, row: number, column: (typeof ORDER_COLUMNS)[number], value: string): Grid {
  const next = clone(grid);
  next[row]![HEADER.indexOf(column)] = value;
  return next;
}

/**
 * Invariants that must hold for any output of the pipeline, whatever the input:
 * - a clean row has every field present and valid,
 * - a flagged row has at least one issue, each naming a real field,
 * - the summary only counts clean rows, and its totals add up.
 */
export function checkInvariants(orders: NormalizedOrder[]): void {
  for (const order of orders) {
    for (const issue of order.issues) {
      if (issue.field !== 'row' && !(ORDER_COLUMNS as readonly string[]).includes(issue.field)) {
        throw new Error(`Issue on unknown field ${issue.field}`);
      }
      if (!issue.message) throw new Error(`Issue ${issue.code} has no message`);
    }
    if (order.issues.length > 0) continue;

    const problems: string[] = [];
    if (!order.order_id) problems.push('order_id');
    if (!order.supplier) problems.push('supplier');
    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(order.order_date ?? '');
    if (!date || !isValidCalendarDate(Number(date[1]), Number(date[2]), Number(date[3]))) problems.push('order_date');
    if (order.amount === null || !Number.isFinite(order.amount) || order.amount < 0) problems.push('amount');
    if (!(SUPPORTED_CURRENCIES as readonly (string | null)[]).includes(order.currency)) problems.push('currency');
    if (!(ORDER_STATUSES as readonly (string | null)[]).includes(order.status)) problems.push('status');
    if (problems.length > 0) {
      throw new Error(`Clean row on line ${order.line} has bad ${problems.join(', ')}: ${JSON.stringify(order)}`);
    }
  }

  const clean = orders.filter((order) => order.issues.length === 0);
  const summary = summarizeOrders(orders);
  if (summary.rows.total !== orders.length || summary.rows.clean !== clean.length) {
    throw new Error(`Summary row counts are wrong: ${JSON.stringify(summary.rows)}`);
  }
  for (const groups of [summary.byStatus, summary.bySupplier]) {
    const count = Object.values(groups).reduce((sum, group) => sum + group.count, 0);
    if (count !== clean.length) throw new Error(`Summary groups count ${count} rows, expected ${clean.length}`);
    for (const currency of SUPPORTED_CURRENCIES) {
      const expectedCents = clean
        .filter((order) => order.currency === currency)
        .reduce((sum, order) => sum + Math.round(order.amount! * 100), 0);
      const actualCents = Math.round(
        Object.values(groups).reduce((sum, group) => sum + (group.totals[currency] ?? 0), 0) * 100,
      );
      if (actualCents !== expectedCents) {
        throw new Error(`Summary ${currency} total ${actualCents / 100}, expected ${expectedCents / 100}`);
      }
    }
  }
}
