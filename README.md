# Supplier Data Cleaner

An Express + TypeScript API that loads a supplier orders CSV, normalizes every row, and flags bad
rows with the reasons they are bad, without dropping any rows or fields. Clean rows, flagged rows
and a summary are exposed over HTTP.

## Requirements

- [Node.js](https://nodejs.org/) 22.12 or later (includes npm). Check with `node --version`.
- Git, to clone the repository

## Setup

```bash
git clone https://github.com/rijoshrc/supplier-data-cleaner.git
cd supplier-data-cleaner
npm install
```

## Running the app

### Development (auto-restarts on code changes)

```bash
npm run dev
```

### Production

```bash
npm run build   # compiles src/ to dist/
npm start       # runs dist/server.js
```

On startup the server reads the CSV once and logs what it found:

```
Loaded 9 rows from .../data/orders.csv: 3 clean, 6 flagged
Supplier data cleaner listening on http://localhost:3000
```

The CSV is only read at startup. After editing it, restart the server.

### Configuration

| Variable     | Default           | Purpose                                               |
| ------------ | ----------------- | ----------------------------------------------------- |
| `PORT`       | `3000`            | Port the server listens on                            |
| `ORDERS_CSV` | `data/orders.csv` | CSV file to load (relative to the current directory) |

Examples:

```bash
# macOS / Linux
PORT=4000 ORDERS_CSV=./my-orders.csv npm run dev
```

```powershell
# Windows PowerShell
$env:PORT = "4000"; $env:ORDERS_CSV = "C:\data\my-orders.csv"; npm run dev
```

If the CSV cannot be loaded (missing file, or a required column missing from the header), the
server prints the reason and exits with code 1.

## API

| Method | Path             | Returns                                                                 |
| ------ | ---------------- | ----------------------------------------------------------------------- |
| GET    | `/health`        | `{ "status": "ok" }`                                                    |
| GET    | `/orders`        | Clean rows, normalized                                                  |
| GET    | `/orders/issues` | Flagged rows: normalized values, original values (`raw`) and `issues` |
| GET    | `/summary`       | Row counts, totals by status and by supplier, issue counts              |

Unknown paths return `404` with `{ "error": "Not found: <METHOD> <path>" }`.

With the server running, open the URLs in a browser or use curl:

```bash
curl http://localhost:3000/orders
curl http://localhost:3000/orders/issues
curl http://localhost:3000/summary
```

### `GET /orders`

```json
{
  "count": 3,
  "orders": [
    {
      "line": 3,
      "order_id": "1002",
      "supplier": "Acme Corp",
      "order_date": "2026-11-02",
      "amount": 1500,
      "currency": "INR",
      "status": "delivered"
    }
  ]
}
```

`line` is the row's line number in the CSV file (the header is line 1).

### `GET /orders/issues`

```json
{
  "count": 6,
  "orders": [
    {
      "line": 9,
      "order_id": "1007",
      "supplier": "Umbrella",
      "order_date": "2026-11-07",
      "amount": null,
      "currency": "INR",
      "status": null,
      "raw": {
        "order_id": "1007",
        "supplier": "Umbrella",
        "order_date": "2026-11-07",
        "amount": "abc",
        "currency": "INR",
        "status": "unknown"
      },
      "issues": [
        { "field": "amount", "code": "INVALID_AMOUNT", "message": "'abc' is not a valid amount" },
        {
          "field": "status",
          "code": "INVALID_STATUS",
          "message": "'unknown' is not a known status (pending, shipped, delivered, cancelled)"
        }
      ]
    }
  ]
}
```

A field that is missing or cannot be normalized is `null`; its original text is always in `raw`.

### `GET /summary`

```json
{
  "rows": { "total": 9, "clean": 3, "flagged": 6 },
  "byStatus": {
    "delivered": { "count": 2, "totals": { "INR": 2700.5 } },
    "shipped": { "count": 1, "totals": { "EUR": 999.99 } }
  },
  "bySupplier": {
    "Acme Corp": { "count": 2, "totals": { "INR": 2700.5 } },
    "Initech": { "count": 1, "totals": { "EUR": 999.99 } }
  },
  "issuesByCode": { "MISSING_DATE": 1, "INVALID_DATE": 1, "DUPLICATE_ROW": 1 }
}
```

- Totals use **clean rows only**, so bad data does not distort them.
- Totals are kept **per currency**: INR, USD and EUR are never added together.
- `issuesByCode` counts flagged rows per issue code (a row with two issues counts under both).

## Input format

The CSV must have a header row containing these columns, in any order and any letter case:

```
order_id,supplier,order_date,amount,currency,status
```

Any other columns are kept and returned as `extraFields`. See `data/orders.csv` for a sample.

### How values are normalized

| Column       | Normalization                                                     | Example                      |
| ------------ | ----------------------------------------------------------------- | ---------------------------- |
| `order_id`   | Trimmed                                                           | `' 1002 '` → `'1002'`        |
| `supplier`   | Trimmed, spaces collapsed, title-cased                            | `' acme corp '` → `'Acme Corp'` |
| `order_date` | `YYYY-MM-DD` or day-first `DD/MM/YYYY` (also `-` or `.`) → ISO    | `'02/11/2026'` → `'2026-11-02'` |
| `amount`     | Thousands separators allowed                                      | `'1,500'` → `1500`           |
| `currency`   | Upper-cased; must be `INR`, `USD` or `EUR`                        | `'inr'` → `'INR'`            |
| `status`     | Lower-cased; must be `pending`, `shipped`, `delivered`, `cancelled` | `'SHIPPED'` → `'shipped'`  |

### Issue codes

| Code                    | Meaning                                                              |
| ----------------------- | -------------------------------------------------------------------- |
| `MISSING_ORDER_ID`      | Order ID is empty                                                    |
| `MISSING_SUPPLIER`      | Supplier is empty                                                    |
| `MISSING_DATE`          | Order date is empty                                                  |
| `INVALID_DATE`          | Not a supported format, or not a real date (e.g. `2026-13-45`)       |
| `MISSING_AMOUNT`        | Amount is empty                                                      |
| `INVALID_AMOUNT`        | Not a number (e.g. `abc`, `1,5`)                                     |
| `NEGATIVE_AMOUNT`       | Amount is below zero (the value is still kept)                       |
| `MISSING_CURRENCY`      | Currency is empty                                                    |
| `INVALID_CURRENCY`      | Not `INR`, `USD` or `EUR`                                            |
| `MISSING_STATUS`        | Status is empty                                                      |
| `INVALID_STATUS`        | Not a known status                                                   |
| `COLUMN_COUNT_MISMATCH` | Row has more or fewer cells than the header (extra cells are kept)   |
| `DUPLICATE_ROW`         | Repeats an earlier row after normalization; the first stays clean    |
| `DUPLICATE_ORDER_ID`    | Reuses an earlier order ID with different details                   |

A row can have several issues. Rows are never dropped.

## Testing

Tests use [Vitest](https://vitest.dev/) and [supertest](https://github.com/ladjs/supertest).

```bash
npm test                # run all tests once
npm run test:watch      # re-run on every save
npm run test:coverage   # run with a coverage report (fails below 95%)
npm run test:mutation   # code mutation testing with Stryker (a few minutes)
npm run typecheck       # type-check the app and the tests
```

The coverage report is printed in the terminal and written to `coverage/index.html`.

| Folder                    | Covers                                                    |
| ------------------------- | --------------------------------------------------------- |
| `tests/unit/normalize/`   | Field normalizers                                         |
| `tests/unit/csv/`         | CSV parsing and loading                                   |
| `tests/unit/validate/`    | Row validation and duplicate detection                    |
| `tests/unit/services/`    | Order store and summary                                   |
| `tests/api/`              | HTTP endpoints, 404s and error handling                   |
| `tests/mutation/`         | CSV data mutation and fuzz tests (see below)              |

### Mutation testing

Two kinds of mutation testing check that the tests themselves are strong, not just that they run
every line.

**CSV data mutation** (`npm run test:data-mutation`, also part of `npm test`) changes the input data:

- `tests/mutation/csvDataMutation.test.ts` takes the sample file and applies one deliberate change at
  a time. Breaking changes (blanking a field, corrupting a value, duplicating a row, adding or
  removing a cell) must flag that row with the exact issue and leave every other row alone.
  Cosmetic changes (padding, letter case, `1,500`, other date formats) and file-level changes
  (CRLF, BOM, quoting, column order, extra columns, blank lines) must change nothing.
- `tests/mutation/csvFuzz.test.ts` uses [fast-check](https://fast-check.dev/) to generate thousands of
  random and half-broken CSV files and checks rules that must always hold: no crash, no row dropped,
  original values kept, clean rows fully valid, summary totals add up, results independent of line
  endings and quoting, repeats flagged, and output that is stable when fed back in. On failure it
  prints the smallest CSV that breaks the rule and a seed to replay it.

**Code mutation** (`npm run test:mutation`) uses [StrykerJS](https://stryker-mutator.io/) to make
small changes to the source (flip `<` to `<=`, delete a condition, empty a string...) and re-runs the
tests. Each change the tests fail to notice "survives" and points at behaviour no test pins down.
It takes a couple of minutes; the HTML report is written to `reports/mutation/index.html`, and the
run fails if the score drops below 80%. A few lines carry a `// Stryker disable` comment where a
change cannot alter behaviour (for example `''` and `'/'` are the same Express route).

Configuration is in `stryker.config.mjs`. It sets `tsconfigFile` to a missing file on purpose:
Stryker's tsconfig rewriting needs TypeScript's JavaScript API, which TypeScript 7 no longer ships,
and Vitest doesn't need it.

## Project structure

```
src/
  server.ts               Entry point: loads the CSV and starts the server
  app.ts                  Express app factory (createApp), used by the server and tests
  types.ts                Shared types and issue codes
  csv/loadOrders.ts       Reads the CSV, keeping original values and line numbers
  normalize/              One normalizer per field
  validate/               Builds normalized rows and flags duplicates
  services/orderStore.ts  Holds the loaded orders in memory
  services/summary.ts     Builds the /summary response
  routes/                 /orders and /summary routes
tests/                    Unit, API and mutation tests
data/orders.csv           Sample data
```

## Scripts

| Script                  | Description                          |
| ----------------------- | ------------------------------------ |
| `npm run dev`           | Start with auto-restart (tsx watch)  |
| `npm run build`         | Compile TypeScript to `dist/`        |
| `npm start`             | Run the compiled server              |
| `npm test`              | Run tests                            |
| `npm run test:watch`    | Run tests in watch mode              |
| `npm run test:coverage` | Run tests with coverage              |
| `npm run test:data-mutation` | Run only the CSV data mutation and fuzz tests |
| `npm run test:mutation` | Run Stryker code mutation testing    |
| `npm run typecheck`     | Type-check app and tests             |
