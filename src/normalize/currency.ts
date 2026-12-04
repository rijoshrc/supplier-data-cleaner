import { fail, ok, type FieldResult } from './result.js';
import { cleanText } from './text.js';

export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

/** Upper-cases the currency code ('inr' -> 'INR') and checks it is supported. */
export function normalizeCurrency(value: string): FieldResult<Currency> {
  const code = cleanText(value).toUpperCase();
  if (code === '') {
    return fail({ field: 'currency', code: 'MISSING_CURRENCY', message: 'Currency is missing' });
  }
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(code)) {
    return fail({
      field: 'currency',
      code: 'INVALID_CURRENCY',
      message: `'${code}' is not a supported currency (${SUPPORTED_CURRENCIES.join(', ')})`,
    });
  }
  return ok(code as Currency);
}
