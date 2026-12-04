import path from 'node:path';
import { createApp } from './app.js';
import { OrderStore } from './services/orderStore.js';

const port = Number(process.env.PORT ?? 3000);
const csvPath = path.resolve(process.env.ORDERS_CSV ?? 'data/orders.csv');

try {
  const store = await OrderStore.fromFile(csvPath);
  console.log(
    `Loaded ${store.all().length} rows from ${csvPath}: ${store.clean().length} clean, ${store.flagged().length} flagged`,
  );

  createApp(store).listen(port, () => {
    console.log(`Supplier data cleaner listening on http://localhost:${port}`);
  });
} catch (error) {
  console.error(`Could not load orders from ${csvPath}:`, error instanceof Error ? error.message : error);
  process.exit(1);
}
