import type { IssueCode, NormalizedOrder } from '../types.js';
import { isClean } from '../validate/validateOrders.js';

/** Order count and amount totals for one group. Totals are per currency: INR, USD and EUR are never added together. */
export interface GroupTotals {
  count: number;
  totals: Record<string, number>;
}

export interface OrdersSummary {
  rows: { total: number; clean: number; flagged: number };
  /** Clean rows grouped by status. */
  byStatus: Record<string, GroupTotals>;
  /** Clean rows grouped by supplier. */
  bySupplier: Record<string, GroupTotals>;
  /** How many flagged rows have each kind of issue (a row with two issues counts under both). */
  issuesByCode: Partial<Record<IssueCode, number>>;
}

/** Converts to whole cents so totals don't pick up floating-point noise (0.1 + 0.2 !== 0.3). */
const toCents = (amount: number): number => Math.round(amount * 100);
const fromCents = (cents: number): number => cents / 100;

/**
 * Groups clean orders by `keyOf`, counting them and totalling amounts per currency.
 * Groups and currencies are returned in alphabetical order so the output is stable.
 */
function groupTotals(orders: NormalizedOrder[], keyOf: (order: NormalizedOrder) => string): Record<string, GroupTotals> {
  const groups = new Map<string, { count: number; cents: Map<string, number> }>();

  for (const order of orders) {
    const key = keyOf(order);
    const group = groups.get(key) ?? { count: 0, cents: new Map<string, number>() };
    group.count += 1;
    // Clean orders always have an amount and currency; the guard keeps this safe if called with others.
    if (order.amount !== null && order.currency !== null) {
      group.cents.set(order.currency, (group.cents.get(order.currency) ?? 0) + toCents(order.amount));
    }
    groups.set(key, group);
  }

  return Object.fromEntries(
    [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, { count, cents }]) => [
        key,
        {
          count,
          totals: Object.fromEntries(
            [...cents.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([currency, total]) => [currency, fromCents(total)]),
          ),
        },
      ]),
  );
}

/** Builds the /summary payload. Totals use clean rows only, so bad data doesn't distort them. */
export function summarizeOrders(orders: readonly NormalizedOrder[]): OrdersSummary {
  const clean = orders.filter(isClean);
  const flagged = orders.filter((order) => !isClean(order));

  const issuesByCode: Partial<Record<IssueCode, number>> = {};
  for (const order of flagged) {
    for (const code of new Set(order.issues.map((issue) => issue.code))) {
      issuesByCode[code] = (issuesByCode[code] ?? 0) + 1;
    }
  }

  return {
    rows: { total: orders.length, clean: clean.length, flagged: flagged.length },
    byStatus: groupTotals(clean, (order) => order.status ?? 'unknown'),
    bySupplier: groupTotals(clean, (order) => order.supplier ?? 'unknown'),
    issuesByCode,
  };
}
