import { fail, ok, type FieldResult } from './result.js';
import { cleanText } from './text.js';

/** Plain number (1500, -200, 1200.50) or one with correctly placed thousands separators (1,500 / 12,345.67). */
const AMOUNT = /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/;

/**
 * Parses an amount, allowing thousands separators: '1,500' -> 1500.
 * A negative amount is still parsed (the value is kept) but is reported as NEGATIVE_AMOUNT.
 */
export function normalizeAmount(value: string): FieldResult<number> {
  const shown = cleanText(value);
  if (shown === '') {
    return fail({ field: 'amount', code: 'MISSING_AMOUNT', message: 'Amount is missing' });
  }
  // Spaces inside the number are ignored ('1 500' -> 1500), but messages show the value as written.
  const text = shown.replace(/\s/g, '');
  if (!AMOUNT.test(text)) {
    return fail({ field: 'amount', code: 'INVALID_AMOUNT', message: `'${shown}' is not a valid amount` });
  }

  // `|| 0` turns '-0' / '-0.00' into a plain 0 rather than JavaScript's negative zero.
  const amount = Number(text.replace(/,/g, '')) || 0;
  if (amount < 0) {
    return {
      value: amount,
      issue: { field: 'amount', code: 'NEGATIVE_AMOUNT', message: `Amount ${amount} is negative` },
    };
  }
  return ok(amount);
}
