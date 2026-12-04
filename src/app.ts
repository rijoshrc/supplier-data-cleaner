import express, { type Express } from 'express';

/**
 * Builds the Express application without starting a server,
 * so it can be exercised directly by supertest in unit tests.
 */
export function createApp(): Express {
  const app = express();

  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
