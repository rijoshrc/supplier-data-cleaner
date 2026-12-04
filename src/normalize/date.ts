import { fail, ok, type FieldResult } from './result.js';
import { cleanText } from './text.js';

/** YYYY-MM-DD (ISO). */
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
/** DD/MM/YYYY (day first), also accepting '-' or '.' as separators. */
const DAY_FIRST_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/** True when year/month/day name a real calendar date (rejects month 13, Feb 30, etc.). */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function toIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Normalizes an order date to ISO YYYY-MM-DD. Accepts YYYY-MM-DD and DD/MM/YYYY.
 * Slash dates are read day-first: '02/11/2026' is 2 November 2026.
 */
export function normalizeDate(value: string): FieldResult<string> {
  const text = cleanText(value);
  if (text === '') {
    return fail({ field: 'order_date', code: 'MISSING_DATE', message: 'Order date is missing' });
  }

  let parts: [year: number, month: number, day: number] | null = null;
  const iso = ISO_DATE.exec(text);
  const dayFirst = DAY_FIRST_DATE.exec(text);
  if (iso) {
    parts = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (dayFirst) {
    parts = [Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1])];
  }

  if (!parts || !isValidCalendarDate(...parts)) {
    return fail({
      field: 'order_date',
      code: 'INVALID_DATE',
      message: `'${text}' is not a valid date (expected YYYY-MM-DD or DD/MM/YYYY)`,
    });
  }
  return ok(toIso(...parts));
}
