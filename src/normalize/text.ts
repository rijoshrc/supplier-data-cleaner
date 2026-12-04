import { fail, ok, type FieldResult } from './result.js';

/** Trims the value and collapses runs of whitespace to a single space. Empty input gives ''. */
export function cleanText(value: string | undefined | null): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

/**
 * Upper-cases the first letter of each word and lower-cases the rest: ' acme  CORP ' -> 'Acme Corp'.
 * A letter whose upper case is more than one character ('ß' -> 'SS', 'ᾀ' -> 'ἈΙ') is left as it is,
 * so title-casing an already title-cased name never changes it.
 */
export function toTitleCase(value: string): string {
  return value.toLowerCase().replace(/(^|[\s\-/&(.])(\p{L})/gu, (_match, separator: string, letter: string) => {
    const upper = letter.toUpperCase();
    return separator + ([...upper].length === 1 ? upper : letter);
  });
}

export function normalizeOrderId(value: string): FieldResult<string> {
  const id = cleanText(value);
  if (id === '') {
    return fail({ field: 'order_id', code: 'MISSING_ORDER_ID', message: 'Order ID is missing' });
  }
  return ok(id);
}

/**
 * Canonical supplier name: cleaned and title-cased, so ' acme corp ' and 'Acme Corp'
 * are the same supplier.
 */
export function normalizeSupplier(value: string): FieldResult<string> {
  const supplier = cleanText(value);
  if (supplier === '') {
    return fail({ field: 'supplier', code: 'MISSING_SUPPLIER', message: 'Supplier is missing' });
  }
  return ok(toTitleCase(supplier));
}
