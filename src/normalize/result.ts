import type { Issue } from '../types.js';

/**
 * What every field normalizer returns: the cleaned value (null when missing or unusable)
 * and, if something was wrong, the issue to attach to the row.
 */
export interface FieldResult<T> {
  value: T | null;
  issue?: Issue;
}

export function ok<T>(value: T): FieldResult<T> {
  return { value };
}

/** A value that could not be used: the field becomes null and the issue is reported. */
export function fail<T>(issue: Issue): FieldResult<T> {
  return { value: null, issue };
}
