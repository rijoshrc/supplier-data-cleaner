import { fail, ok, type FieldResult } from './result.js';
import { cleanText } from './text.js';

/** YYYY-MM-DD (ISO). */
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
/** DD/MM/YYYY (day first), also accepting '-' or '.' as separators. */
const DAY_FIRST_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/** Gregorian leap year: every 4th year, except centuries, except every 400th year. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * True when year/month/day name a real calendar date (rejects month 13, Feb 30, etc.).
 * Checked arithmetically rather than with `Date`, which maps years 0-99 to 1900-1999.
 */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (day < 1) return false;
  // Stryker disable next-line ConditionalExpression,LogicalOperator: kept for clarity; such months
  // have no DAYS_IN_MONTH entry, so the comparison below rejects them anyway.
  if (month < 1 || month > 12) return false;
  const daysInMonth = month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1]!;
  return day <= daysInMonth;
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
