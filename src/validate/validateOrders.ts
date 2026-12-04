import {
  cleanText,
  normalizeAmount,
  normalizeCurrency,
  normalizeDate,
  normalizeOrderId,
  normalizeStatus,
  normalizeSupplier,
  type FieldResult,
} from '../normalize/index.js';
import { ORDER_COLUMNS, type Issue, type NormalizedOrder, type RawOrderRecord } from '../types.js';

function issuesOf(...results: FieldResult<unknown>[]): Issue[] {
  return results.flatMap((result) => (result.issue ? [result.issue] : []));
}

/** Normalizes every field of one row and collects the problems found in it. */
export function normalizeOrder(record: RawOrderRecord): NormalizedOrder {
  const { raw } = record;
  const orderId = normalizeOrderId(raw.order_id);
  const supplier = normalizeSupplier(raw.supplier);
  const date = normalizeDate(raw.order_date);
  const amount = normalizeAmount(raw.amount);
  const currency = normalizeCurrency(raw.currency);
  const status = normalizeStatus(raw.status);

  const issues: Issue[] = [];
  if (record.cellCount !== record.expectedCellCount) {
    issues.push({
      field: 'row',
      code: 'COLUMN_COUNT_MISMATCH',
      message: `Row has ${record.cellCount} cells but the header has ${record.expectedCellCount}`,
    });
  }
  issues.push(...issuesOf(orderId, supplier, date, amount, currency, status));

  return {
    line: record.line,
    order_id: orderId.value,
    supplier: supplier.value,
    order_date: date.value,
    amount: amount.value,
    currency: currency.value,
    status: status.value,
    raw,
    ...(record.extraCells.length > 0 ? { extraCells: record.extraCells } : {}),
    ...(record.extraFields ? { extraFields: record.extraFields } : {}),
    issues,
  };
}

/**
 * Identity of a row for duplicate detection: its normalized values, falling back to the
 * cleaned raw text where a value could not be normalized, so ' acme corp ' and 'Acme Corp'
 * match but two rows with different bad values do not.
 */
function rowKey(order: NormalizedOrder): string {
  return JSON.stringify(
    // Stryker disable next-line MethodExpression: upper- or lower-casing gives the same matches.
    ORDER_COLUMNS.map((column) => order[column] ?? cleanText(order.raw[column]).toLowerCase()),
  );
}

/**
 * Adds duplicate issues in place. The first occurrence stays as it is; each later one gets:
 * - DUPLICATE_ROW when it repeats an earlier row exactly (after normalization), or
 * - DUPLICATE_ORDER_ID when it reuses an earlier order ID with different details.
 */
export function flagDuplicates(orders: NormalizedOrder[]): NormalizedOrder[] {
  const firstLineByRow = new Map<string, number>();
  // Rows without an order ID are never stored here, so looking up null always finds nothing.
  const firstLineByOrderId = new Map<string | null, number>();

  for (const order of orders) {
    const key = rowKey(order);
    const sameRowLine = firstLineByRow.get(key);
    const sameIdLine = firstLineByOrderId.get(order.order_id);

    if (sameRowLine !== undefined) {
      order.issues.push({
        field: 'row',
        code: 'DUPLICATE_ROW',
        message: `Duplicate of the row on line ${sameRowLine}`,
      });
    } else if (sameIdLine !== undefined) {
      order.issues.push({
        field: 'order_id',
        code: 'DUPLICATE_ORDER_ID',
        message: `Order ID ${order.order_id} is already used on line ${sameIdLine} with different details`,
      });
    }

    if (sameRowLine === undefined) firstLineByRow.set(key, order.line);
    if (order.order_id !== null && sameIdLine === undefined) {
      firstLineByOrderId.set(order.order_id, order.line);
    }
  }
  return orders;
}

/** Full pipeline for parsed rows: normalize each row, then flag duplicates across rows. */
export function validateOrders(records: RawOrderRecord[]): NormalizedOrder[] {
  return flagDuplicates(records.map(normalizeOrder));
}

export function isClean(order: NormalizedOrder): boolean {
  return order.issues.length === 0;
}
