/**
 * Property-based CSV data mutation ("fuzzing") with fast-check: generate many random, half-valid
 * and broken CSV files and check rules that must hold for every one of them. When a rule fails,
 * fast-check shrinks the input to the smallest CSV that still breaks it and prints it.
 *
 * Re-run a failure exactly with the seed fast-check prints: fc.assert(..., { seed, path }).
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toTitleCase } from '../../src/normalize/text.js';
import { checkInvariants, codes, HEADER, run, toCsv, values, type Grid } from './csvTestKit.js';

const RUNS = { numRuns: 300 };

// ---------- cell generators ----------

/** Text that is awkward for CSV: quotes, commas, line breaks, tabs, Unicode, look-alike values. */
const nastyText = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.string({ unit: 'grapheme', maxLength: 8 }),
  fc.constantFrom('', ' ', '\t', '"', '""', ',', ',,', '\n', 'a\nb', ' x ', 'null', 'undefined', 'NaN', '0', '-', '﻿', '₹', 'é', '😀'),
).map((text) => text.replace(/\r/g, '')); // the loader turns \r into \n, so keep raw comparisons exact

/** Upper-, lower- or mixed-cases a value and maybe pads it: valid values must survive this. */
const noisy = (value: string) =>
  fc.tuple(fc.constantFrom('as-is', 'upper', 'lower'), fc.constantFrom('', ' ', '  ', '\t')).map(([casing, pad]) => {
    const cased = casing === 'upper' ? value.toUpperCase() : casing === 'lower' ? value.toLowerCase() : value;
    return `${pad}${cased}${pad}`;
  });

const validYear = fc.integer({ min: 1000, max: 9999 });
const validMonth = fc.integer({ min: 1, max: 12 });
const safeDay = fc.integer({ min: 1, max: 28 });
const pad2 = (n: number) => String(n).padStart(2, '0');

/** A valid date written in any supported way, with its expected ISO form. */
const validDate = fc
  .tuple(validYear, validMonth, safeDay, fc.constantFrom('iso', '/', '-', '.'), fc.boolean())
  .map(([y, m, d, style, zeroPad]) => {
    const mm = zeroPad ? pad2(m) : String(m);
    const dd = zeroPad ? pad2(d) : String(d);
    return {
      text: style === 'iso' ? `${y}-${mm}-${dd}` : `${dd}${style}${mm}${style}${y}`,
      iso: `${y}-${pad2(m)}-${pad2(d)}`,
    };
  });

/** Any date-like text, valid or not: out-of-range parts, wrong separators, junk. */
const anyDate = fc.oneof(
  validDate.map((d) => d.text),
  fc
    .tuple(fc.integer({ min: 0, max: 99999 }), fc.integer({ min: 0, max: 99 }), fc.integer({ min: 0, max: 99 }), fc.constantFrom('-', '/', '.', ' ', ''))
    .chain(([y, m, d, sep]) => fc.constantFrom(`${y}${sep}${m}${sep}${d}`, `${d}${sep}${m}${sep}${y}`)),
  nastyText,
);

/** A valid non-negative amount written with or without thousands separators, and its value. */
const validAmount = fc
  .tuple(fc.integer({ min: 0, max: 999_999_999 }), fc.boolean(), fc.constantFrom(0, 1, 2))
  .map(([cents, commas, decimals]) => {
    const whole = Math.floor(cents / 100);
    const fraction = String(cents % 100).padStart(2, '0').slice(0, decimals);
    const wholeText = commas ? whole.toLocaleString('en-US') : String(whole);
    const text = decimals > 0 ? `${wholeText}.${fraction}` : wholeText;
    return { text, value: Number(text.replace(/,/g, '')) };
  });

const anyAmount = fc.oneof(
  validAmount.map((a) => a.text),
  validAmount.map((a) => `-${a.text}`),
  fc.double({ noNaN: false }).map(String),
  fc.constantFrom('1,5', '1,50,000', '.5', '5.', '+5', '1e3', '$5', '5 INR', '--1', '1.2.3'),
  nastyText,
);

const anyCurrency = fc.oneof(fc.constantFrom('INR', 'USD', 'EUR').chain(noisy), fc.constantFrom('GBP', 'IN', '₹', 'usd ', 'U S D'), nastyText);
const anyStatus = fc.oneof(
  fc.constantFrom('pending', 'shipped', 'delivered', 'cancelled').chain(noisy),
  fc.constantFrom('canceled', 'unknown', 'in transit'),
  nastyText,
);
const supplierName = fc
  .array(fc.stringMatching(/^[a-z]{1,8}$/), { minLength: 1, maxLength: 3 })
  .map((words) => words.join(' '));
const anySupplier = fc.oneof(supplierName.chain(noisy), nastyText);
/** A modest pool of IDs, so reused IDs happen now and then. */
const anyOrderId = fc.oneof(fc.integer({ min: 1, max: 30 }).map(String), fc.constantFrom('', ' '), nastyText);

/**
 * Each cell is a valid (if messily written) value 4 times in 5 and anything at all otherwise, so
 * about a quarter of rows are fully valid and the clean path gets exercised as much as the flags.
 */
const mostlyValid = (valid: fc.Arbitrary<string>, broken: fc.Arbitrary<string>) =>
  fc.oneof({ weight: 4, arbitrary: valid }, { weight: 1, arbitrary: broken });

const rowCells = fc.tuple(
  mostlyValid(fc.integer({ min: 1, max: 30 }).map(String).chain(noisy), anyOrderId),
  mostlyValid(supplierName.chain(noisy), anySupplier),
  mostlyValid(validDate.map((d) => d.text), anyDate),
  mostlyValid(validAmount.map((a) => a.text).chain(noisy), anyAmount),
  mostlyValid(fc.constantFrom('INR', 'USD', 'EUR').chain(noisy), anyCurrency),
  mostlyValid(fc.constantFrom('pending', 'shipped', 'delivered', 'cancelled').chain(noisy), anyStatus),
);

/** A row of six cells, sometimes with cells missing or extra (never fewer than 2, so it can't be a blank line). */
const anyRow: fc.Arbitrary<string[]> = rowCells
  .chain((cells) =>
    fc.oneof(
      { weight: 8, arbitrary: fc.constant<string[]>([...cells]) },
      { weight: 1, arbitrary: fc.integer({ min: 2, max: 5 }).map((n) => cells.slice(0, n)) },
      { weight: 1, arbitrary: fc.array(nastyText, { minLength: 1, maxLength: 3 }).map((extra) => [...cells, ...extra]) },
    ),
  )
  // A row that is a single empty cell (or only empty cells and no commas) would be a blank line.
  .filter((row) => row.length >= 2);

/** Random rows, plus exact copies of some of them inserted at random places, so duplicates occur. */
const anyGrid: fc.Arbitrary<Grid> = fc
  .array(anyRow, { maxLength: 25 })
  .chain((rows) =>
    rows.length === 0
      ? fc.constant(rows)
      : fc
          .array(fc.tuple(fc.nat(rows.length - 1), fc.nat(rows.length)), { maxLength: 3 })
          .map((copies) => {
            const out = [...rows];
            for (const [from, to] of copies) out.splice(to, 0, [...rows[from]!]);
            return out;
          }),
  )
  .map((rows) => [HEADER, ...rows]);

const csvStyle = fc.record({ eol: fc.constantFrom('\n', '\r\n'), alwaysQuote: fc.boolean() });

// ---------- properties ----------

describe('fuzzed CSV files', () => {
  it('never crash, never drop a row, and keep every original value', () => {
    fc.assert(
      fc.property(anyGrid, csvStyle, (grid, style) => {
        const orders = run(toCsv(grid, style));
        const rows = grid.slice(1);

        expect(orders).toHaveLength(rows.length);
        orders.forEach((order, index) => {
          const cells = rows[index]!;
          HEADER.forEach((column, columnIndex) => {
            expect(order.raw[column]).toBe(cells[columnIndex] ?? '');
          });
          if (cells.length > HEADER.length) expect(order.extraCells).toEqual(cells.slice(HEADER.length));
          if (cells.length !== HEADER.length) expect(codes(order)).toContain('COLUMN_COUNT_MISMATCH');
        });
      }),
      RUNS,
    );
  });

  it('only let fully valid rows through as clean, and keep the summary consistent', () => {
    fc.assert(
      fc.property(anyGrid, csvStyle, (grid, style) => {
        checkInvariants(run(toCsv(grid, style)));
      }),
      RUNS,
    );
  });

  it('give the same results whatever the line endings or quoting', () => {
    fc.assert(
      fc.property(anyGrid, (grid) => {
        const strip = (orders: ReturnType<typeof run>) =>
          orders.map((order) => ({ line: order.line, ...values(order), codes: codes(order) }));
        const plain = strip(run(toCsv(grid)));
        expect(strip(run(toCsv(grid, { eol: '\r\n' })))).toEqual(plain);
        expect(strip(run(toCsv(grid, { alwaysQuote: true })))).toEqual(plain);
      }),
      RUNS,
    );
  });

  it('flag any repeated row as a duplicate', () => {
    fc.assert(
      fc.property(anyGrid.filter((grid) => grid.length > 1), fc.nat(), (grid, pick) => {
        const row = grid[1 + (pick % (grid.length - 1))]!;
        const orders = run(toCsv([...grid, [...row]]));
        expect(codes(orders.at(-1)!)).toContain('DUPLICATE_ROW');
      }),
      RUNS,
    );
  });

  it('give each issue at most once per row', () => {
    fc.assert(
      fc.property(anyGrid, (grid) => {
        for (const order of run(toCsv(grid))) {
          expect(new Set(codes(order)).size).toBe(codes(order).length);
        }
      }),
      RUNS,
    );
  });
});

describe('fuzzed valid files', () => {
  /** Valid rows with unique IDs, written in random (but supported) styles, plus what they mean. */
  const validRows = fc
    .array(fc.tuple(supplierName, validDate, validAmount, fc.constantFrom('INR', 'USD', 'EUR'), fc.constantFrom('pending', 'shipped', 'delivered', 'cancelled')), {
      maxLength: 20,
    })
    .chain((rows) =>
      fc.tuple(
        ...rows.map(([supplier, date, amount, currency, status], index) =>
          fc.tuple(noisy(supplier), noisy(currency), noisy(status), fc.constantFrom('', ' ')).map(([s, c, st, pad]) => ({
            cells: [`${pad}${index + 1}${pad}`, s, date.text, `${pad}${amount.text}${pad}`, c, st],
            expected: {
              order_id: String(index + 1),
              supplier: toTitleCase(supplier),
              order_date: date.iso,
              amount: amount.value,
              currency,
              status,
            },
          })),
        ),
      ),
    );

  it('are always fully clean and normalize to the expected values', () => {
    fc.assert(
      fc.property(validRows, csvStyle, (rows, style) => {
        const orders = run(toCsv([HEADER, ...rows.map((row) => row.cells)], style));
        expect(orders.map(codes)).toEqual(rows.map(() => []));
        expect(orders.map(values)).toEqual(rows.map((row) => row.expected));
      }),
      RUNS,
    );
  });

  it('come back unchanged when the normalized output is fed back in (idempotence)', () => {
    fc.assert(
      fc.property(anyGrid, (grid) => {
        const clean = run(toCsv(grid)).filter((order) => order.issues.length === 0);
        const again = run(toCsv([HEADER, ...clean.map((order) => HEADER.map((column) => String(values(order)[column])))]));
        expect(again.map(codes)).toEqual(clean.map(() => []));
        expect(again.map(values)).toEqual(clean.map(values));
      }),
      RUNS,
    );
  });
});
