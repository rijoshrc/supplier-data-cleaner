import express, { type ErrorRequestHandler, type Express } from 'express';
import { ordersRouter } from './routes/orders.js';
import { summaryRouter } from './routes/summary.js';
import type { OrderStore } from './services/orderStore.js';

/**
 * Builds the Express application without starting a server. The store is passed in, so tests
 * can build an app over any data without touching the filesystem.
 */
export function createApp(store: OrderStore): Express {
  const app = express();

  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/orders', ordersRouter(store));
  app.use('/summary', summaryRouter(store));

  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    // Client errors (e.g. a malformed JSON body) carry a 4xx status and a safe message from Express.
    // Express only calls this with a truthy error, so property access is safe.
    const status = Number(err.status ?? err.statusCode);
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: err.expose ? err.message : 'Bad request' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(errorHandler);

  return app;
}
