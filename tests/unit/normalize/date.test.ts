import { describe, expect, it } from 'vitest';
import { isLeapYear, isValidCalendarDate, normalizeDate } from '../../../src/normalize/date.js';

describe('isLeapYear', () => {
  it.each([2024, 2028, 2000, 1600, 0])('%i is a leap year', (year) => {
    expect(isLeapYear(year)).toBe(true);
  });

  it.each([2023, 2026, 1900, 2100, 1])('%i is not a leap year', (year) => {
    expect(isLeapYear(year)).toBe(false);
  });
});

describe('isValidCalendarDate: last day of every month', () => {
  // [month, last valid day] in a non-leap year
  it.each([
    [1, 31], [2, 28], [3, 31], [4, 30], [5, 31], [6, 30],
    [7, 31], [8, 31], [9, 30], [10, 31], [11, 30], [12, 31],
  ])('month %i has %i days', (month, lastDay) => {
    expect(isValidCalendarDate(2026, month, lastDay)).toBe(true);
    expect(isValidCalendarDate(2026, month, lastDay + 1)).toBe(false);
  });

  it('February has 29 days only in leap years', () => {
    expect(isValidCalendarDate(2024, 2, 29)).toBe(true);
    expect(isValidCalendarDate(2024, 2, 30)).toBe(false);
    expect(isValidCalendarDate(2026, 2, 29)).toBe(false);
  });

  it('a leap year only changes February', () => {
    expect(isValidCalendarDate(2024, 1, 31)).toBe(true);
    expect(isValidCalendarDate(2024, 3, 30)).toBe(true);
    expect(isValidCalendarDate(2024, 4, 31)).toBe(false);
    expect(isValidCalendarDate(2024, 1, 32)).toBe(false);
  });
});

describe('isValidCalendarDate', () => {
  it.each([
    [2026, 11, 2],
    [2026, 1, 31],
    [2026, 12, 31],
    [2024, 2, 29], // leap year
    [2000, 2, 29], // divisible by 400: leap year
  ])('accepts %i-%i-%i', (year, month, day) => {
    expect(isValidCalendarDate(year, month, day)).toBe(true);
  });

  it.each([
    [2026, 13, 1, 'month 13'],
    [2026, 0, 1, 'month 0'],
    [2026, 1, 0, 'day 0'],
    [2026, 1, 32, 'day 32'],
    [2026, 4, 31, 'April 31'],
    [2023, 2, 29, 'Feb 29 in a non-leap year'],
    [1900, 2, 29, 'Feb 29 in 1900 (century, not leap)'],
    [2026, 13, 45, 'month 13, day 45'],
  ])('rejects %i-%i-%i (%s)', (year, month, day) => {
    expect(isValidCalendarDate(year, month, day)).toBe(false);
  });
});

describe('normalizeDate', () => {
  describe('valid dates', () => {
    it.each([
      ['2026-11-02', '2026-11-02'],
      ['2026-1-5', '2026-01-05'],
      ['  2026-11-02  ', '2026-11-02'],
      ['02/11/2026', '2026-11-02'], // day first: 2 November
      ['2/11/2026', '2026-11-02'],
      ['31/12/2026', '2026-12-31'],
      ['02-11-2026', '2026-11-02'],
      ['02.11.2026', '2026-11-02'],
      ['29/02/2024', '2024-02-29'],
      ['0050-01-01', '0050-01-01'], // years below 1000 keep their leading zeros
      ['01/01/0999', '0999-01-01'],
    ])('normalizes %j to %j', (input, expected) => {
      expect(normalizeDate(input)).toEqual({ value: expected });
    });

    it('reads slash dates day-first, not month-first', () => {
      expect(normalizeDate('05/11/2026').value).toBe('2026-11-05');
      expect(normalizeDate('11/05/2026').value).toBe('2026-05-11');
    });
  });

  describe('missing dates', () => {
    it.each(['', '   '])('reports %j as missing', (input) => {
      expect(normalizeDate(input)).toEqual({
        value: null,
        issue: { field: 'order_date', code: 'MISSING_DATE', message: 'Order date is missing' },
      });
    });
  });

  describe('invalid dates', () => {
    it.each([
      '2026-13-45', // from the sample file
      '2026-02-30',
      '2023-02-29',
      '31/04/2026',
      '12/31/2026', // month-first US date: month 31 does not exist
      '2026/11/02', // year-first with slashes is not a supported format
      '20261102',
      '02/11/26', // two-digit year
      'November 2, 2026',
      '2026-11-02T10:00:00Z',
      'not a date',
      'abc',
      // junk before or after an otherwise valid date
      'x2026-11-02',
      '12026-11-02', // five-digit year
      '2026-11-02x',
      '2026-11-022',
      'x02/11/2026',
      '102/11/2026',
      '02/11/2026x',
      '02/11/20261',
    ])('rejects %j', (input) => {
      expect(normalizeDate(input)).toEqual({
        value: null,
        issue: {
          field: 'order_date',
          code: 'INVALID_DATE',
          message: `'${input.trim()}' is not a valid date (expected YYYY-MM-DD or DD/MM/YYYY)`,
        },
      });
    });
  });
});
