import { Router } from 'express';
import type { OrderStore } from '../services/orderStore.js';
import type { NormalizedOrder } from '../types.js';

/**
 * Clean rows are returned as plain normalized orders: their raw values and empty issue list add
 * nothing. Extra CSV columns are kept, so no data is lost.
 */
function toCleanOrder({ line, order_id, supplier, order_date, amount, currency, status, extraFields }: NormalizedOrder) {
  return { line, order_id, supplier, order_date, amount, currency, status, ...(extraFields ? { extraFields } : {}) };
}

export function ordersRouter(store: OrderStore): Router {
  const router = Router();

  /** Rows that passed every check, normalized. */
  // Stryker disable next-line StringLiteral: Express treats '' and '/' as the same route.
  router.get('/', (_req, res) => {
    const orders = store.clean().map(toCleanOrder);
    res.json({ count: orders.length, orders });
  });

  /** Rows with at least one issue: normalized values, original values and the reasons. */
  router.get('/issues', (_req, res) => {
    const orders = store.flagged();
    res.json({ count: orders.length, orders });
  });

  return router;
}
