import type { NormalizedOrder, RawOrder, RawOrderRecord } from '../src/types.js';

/** A valid raw row; override any column to make it invalid. */
export const VALID_RAW: RawOrder = {
  order_id: '1',
  supplier: 'Acme Corp',
  order_date: '2026-11-02',
  amount: '100',
  currency: 'INR',
  status: 'pending',
};

/** Builds a well-formed parsed row (as the CSV loader would) on the given line. */
export function rawRecord(overrides: Partial<RawOrder> = {}, line = 2): RawOrderRecord {
  return {
    line,
    raw: { ...VALID_RAW, ...overrides },
    cellCount: 6,
    expectedCellCount: 6,
    extraCells: [],
  };
}

/** Builds several rows on consecutive lines starting at 2, like a CSV file. */
export function rawRecords(...rows: Partial<RawOrder>[]): RawOrderRecord[] {
  return rows.map((overrides, index) => rawRecord(overrides, index + 2));
}

/** A hand-built normalized order, for testing code that consumes them. */
export function normalizedOrder(overrides: Partial<NormalizedOrder> = {}): NormalizedOrder {
  return {
    line: 2,
    order_id: '1',
    supplier: 'Acme Corp',
    order_date: '2026-11-02',
    amount: 100,
    currency: 'INR',
    status: 'pending',
    raw: { ...VALID_RAW },
    issues: [],
    ...overrides,
  };
}

/** Issue codes of each order, in order: handy for comparing whole files at a glance. */
export function issueCodes(orders: NormalizedOrder[]): string[][] {
  return orders.map((order) => order.issues.map((issue) => issue.code));
}

/** The sample file from the brief, as text. */
export const SAMPLE_CSV = `order_id,supplier,order_date,amount,currency,status
1001,Acme Corp,2026-11-02,1200.50,INR,delivered
1002, acme corp ,02/11/2026,"1,500",inr,Delivered
1003,Globex,,800,USD,pending
1004,Initech,2026-13-45,450,INR,shipped
1005,Globex,2026-11-05,-200,INR,cancelled
1006,,2026-11-06,300,INR,pending
1001,Acme Corp,2026-11-02,1200.50,INR,delivered
1007,Umbrella,2026-11-07,abc,INR,unknown
1008,Initech,2026-11-08,999.99,EUR,SHIPPED
`;
