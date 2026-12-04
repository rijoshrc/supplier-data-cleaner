import { describe, expect, it } from 'vitest';
import { fail, ok } from '../../../src/normalize/result.js';

describe('field result helpers', () => {
  it('ok wraps a value with no issue', () => {
    expect(ok(42)).toEqual({ value: 42 });
    expect(ok(42)).not.toHaveProperty('issue');
  });

  it('fail gives a null value and the issue', () => {
    const issue = { field: 'amount', code: 'INVALID_AMOUNT', message: 'bad' } as const;
    expect(fail(issue)).toEqual({ value: null, issue });
  });
});
