import { loadOrdersFromFile } from '../csv/loadOrders.js';
import type { NormalizedOrder, RawOrderRecord } from '../types.js';
import { isClean, validateOrders } from '../validate/validateOrders.js';

/**
 * Holds the normalized orders in memory. The CSV is read and cleaned once, when the store is
 * created; routes only read from it.
 */
export class OrderStore {
  private readonly orders: readonly NormalizedOrder[];

  constructor(records: RawOrderRecord[]) {
    this.orders = validateOrders(records);
  }

  /** Builds a store from a CSV file on disk. */
  static async fromFile(filePath: string): Promise<OrderStore> {
    return new OrderStore(await loadOrdersFromFile(filePath));
  }

  /** Every row, clean or not, in file order. */
  all(): readonly NormalizedOrder[] {
    return this.orders;
  }

  /** Rows with no issues. */
  clean(): NormalizedOrder[] {
    return this.orders.filter(isClean);
  }

  /** Rows with at least one issue. */
  flagged(): NormalizedOrder[] {
    return this.orders.filter((order) => !isClean(order));
  }
}
