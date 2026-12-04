import { Router } from 'express';
import type { OrderStore } from '../services/orderStore.js';
import { summarizeOrders } from '../services/summary.js';

export function summaryRouter(store: OrderStore): Router {
  const router = Router();

  /** Row counts, clean-order totals by status and by supplier, and issue counts. */
  // Stryker disable next-line StringLiteral: Express treats '' and '/' as the same route.
  router.get('/', (_req, res) => {
    res.json(summarizeOrders(store.all()));
  });

  return router;
}
