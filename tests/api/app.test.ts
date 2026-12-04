import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseOrdersCsv } from '../../src/csv/loadOrders.js';
import { OrderStore } from '../../src/services/orderStore.js';
import { SAMPLE_CSV } from '../helpers.js';

const sampleApp = () => createApp(new OrderStore(parseOrdersCsv(SAMPLE_CSV)));
const emptyApp = () => createApp(new OrderStore([]));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /health', () => {
  it('reports the service is up', async () => {
    const res = await request(sampleApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('GET /orders', () => {
  it('returns only the clean rows, normalized, as JSON', async () => {
    const res = await request(sampleApp()).get('/orders');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      count: 3,
      orders: [
        { line: 2, order_id: '1001', supplier: 'Acme Corp', order_date: '2026-11-02', amount: 1200.5, currency: 'INR', status: 'delivered' },
        { line: 3, order_id: '1002', supplier: 'Acme Corp', order_date: '2026-11-02', amount: 1500, currency: 'INR', status: 'delivered' },
        { line: 10, order_id: '1008', supplier: 'Initech', order_date: '2026-11-08', amount: 999.99, currency: 'EUR', status: 'shipped' },
      ],
    });
  });

  it('does not include raw values or issues for clean rows', async () => {
    const res = await request(sampleApp()).get('/orders');
    for (const order of res.body.orders) {
      expect(order).not.toHaveProperty('raw');
      expect(order).not.toHaveProperty('issues');
    }
  });

  it('includes extra CSV columns so no data is lost', async () => {
    const csv = 'order_id,supplier,order_date,amount,currency,status,notes\n1,Acme,2026-01-01,10,INR,pending,rush order';
    const res = await request(createApp(new OrderStore(parseOrdersCsv(csv)))).get('/orders');
    expect(res.body.orders[0].extraFields).toEqual({ notes: 'rush order' });
  });

  it('returns an empty list when there are no clean rows', async () => {
    const res = await request(emptyApp()).get('/orders');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 0, orders: [] });
  });

  it('accepts a trailing slash and ignores query parameters', async () => {
    const app = sampleApp();
    expect((await request(app).get('/orders/')).body.count).toBe(3);
    expect((await request(app).get('/orders?status=pending')).body.count).toBe(3);
  });
});

describe('GET /orders/issues', () => {
  it('returns every flagged row with its reasons', async () => {
    const res = await request(sampleApp()).get('/orders/issues');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(6);
    expect(
      res.body.orders.map((order: { order_id: string; issues: { code: string }[] }) => [
        order.order_id,
        order.issues.map((issue) => issue.code),
      ]),
    ).toEqual([
      ['1003', ['MISSING_DATE']],
      ['1004', ['INVALID_DATE']],
      ['1005', ['NEGATIVE_AMOUNT']],
      ['1006', ['MISSING_SUPPLIER']],
      ['1001', ['DUPLICATE_ROW']],
      ['1007', ['INVALID_AMOUNT', 'INVALID_STATUS']],
    ]);
  });

  it('returns the normalized values, the original values and readable messages', async () => {
    const res = await request(sampleApp()).get('/orders/issues');
    const row = res.body.orders.find((order: { order_id: string }) => order.order_id === '1007');
    expect(row).toEqual({
      line: 9,
      order_id: '1007',
      supplier: 'Umbrella',
      order_date: '2026-11-07',
      amount: null,
      currency: 'INR',
      status: null,
      raw: {
        order_id: '1007',
        supplier: 'Umbrella',
        order_date: '2026-11-07',
        amount: 'abc',
        currency: 'INR',
        status: 'unknown',
      },
      issues: [
        { field: 'amount', code: 'INVALID_AMOUNT', message: "'abc' is not a valid amount" },
        {
          field: 'status',
          code: 'INVALID_STATUS',
          message: "'unknown' is not a known status (pending, shipped, delivered, cancelled)",
        },
      ],
    });
  });

  it('returns an empty list when nothing is flagged', async () => {
    const res = await request(emptyApp()).get('/orders/issues');
    expect(res.body).toEqual({ count: 0, orders: [] });
  });
});

describe('/orders and /orders/issues together', () => {
  it('cover every row exactly once', async () => {
    const app = sampleApp();
    const clean = (await request(app).get('/orders')).body.orders;
    const flagged = (await request(app).get('/orders/issues')).body.orders;
    const lines = [...clean, ...flagged].map((order: { line: number }) => order.line).sort((a, b) => a - b);
    expect(lines).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('GET /summary', () => {
  it('returns counts and per-currency totals by status and supplier', async () => {
    const res = await request(sampleApp()).get('/summary');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      rows: { total: 9, clean: 3, flagged: 6 },
      byStatus: {
        delivered: { count: 2, totals: { INR: 2700.5 } },
        shipped: { count: 1, totals: { EUR: 999.99 } },
      },
      bySupplier: {
        'Acme Corp': { count: 2, totals: { INR: 2700.5 } },
        Initech: { count: 1, totals: { EUR: 999.99 } },
      },
    });
    expect(Object.values(res.body.issuesByCode).reduce((a, b) => (a as number) + (b as number), 0)).toBe(7);
  });

  it('works with no data', async () => {
    const res = await request(emptyApp()).get('/summary');
    expect(res.body).toEqual({
      rows: { total: 0, clean: 0, flagged: 0 },
      byStatus: {},
      bySupplier: {},
      issuesByCode: {},
    });
  });
});

describe('unknown routes and methods', () => {
  it.each(['/nope', '/orders/123', '/orders/issues/extra', '/summary/x'])('returns a JSON 404 for GET %s', async (url) => {
    const res = await request(sampleApp()).get(url);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: `Not found: GET ${url}` });
  });

  it.each([
    ['post', '/orders'],
    ['put', '/orders'],
    ['delete', '/orders/issues'],
    ['patch', '/summary'],
  ] as const)('returns a JSON 404 for %s %s', async (method, url) => {
    const res = await request(sampleApp())[method](url);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe(`Not found: ${method.toUpperCase()} ${url}`);
  });
});

describe('error handling', () => {
  it('returns a JSON 500 without leaking details when something throws', async () => {
    const store = new OrderStore([]);
    vi.spyOn(store, 'clean').mockImplementation(() => {
      throw new Error('secret internal detail');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(createApp(store)).get('/orders');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(consoleError).toHaveBeenCalledOnce();
  });

  it('returns a JSON 400, not a 500, for a malformed JSON request body', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(sampleApp())
      .post('/orders')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('uses a generic message for client errors that are not safe to show', async () => {
    const store = new OrderStore([]);
    vi.spyOn(store, 'clean').mockImplementation(() => {
      throw Object.assign(new Error('internal detail'), { statusCode: 403 });
    });
    const res = await request(createApp(store)).get('/orders');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Bad request' });
  });

  it.each([
    [500, 'statusCode'],
    [503, 'statusCode'],
    [302, 'statusCode'],
    [200, 'status'],
    [399, 'status'],
  ])('treats an error carrying %i (%s) as an internal 500', async (code, property) => {
    const store = new OrderStore([]);
    vi.spyOn(store, 'clean').mockImplementation(() => {
      throw Object.assign(new Error('internal detail'), { [property]: code, expose: true });
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(createApp(store)).get('/orders');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
    expect(consoleError).toHaveBeenCalledOnce();
  });

  it.each([400, 404, 499])('passes a %i client error through with its exposed message', async (code) => {
    const store = new OrderStore([]);
    vi.spyOn(store, 'clean').mockImplementation(() => {
      throw Object.assign(new Error('safe message'), { status: code, expose: true });
    });
    const res = await request(createApp(store)).get('/orders');
    expect(res.status).toBe(code);
    expect(res.body).toEqual({ error: 'safe message' });
  });

  it('treats a thrown non-Error value as a 500', async () => {
    const store = new OrderStore([]);
    vi.spyOn(store, 'all').mockImplementation(() => {
      throw 'boom';
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(createApp(store)).get('/summary');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });
});
