import { fail, ok, type FieldResult } from './result.js';
import { cleanText } from './text.js';

export const ORDER_STATUSES = ['pending', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Lower-cases the status ('SHIPPED' -> 'shipped') and checks it is a known one. */
export function normalizeStatus(value: string): FieldResult<OrderStatus> {
  const status = cleanText(value).toLowerCase();
  if (status === '') {
    return fail({ field: 'status', code: 'MISSING_STATUS', message: 'Status is missing' });
  }
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
    return fail({
      field: 'status',
      code: 'INVALID_STATUS',
      message: `'${status}' is not a known status (${ORDER_STATUSES.join(', ')})`,
    });
  }
  return ok(status as OrderStatus);
}
