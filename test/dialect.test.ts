import { describe, expect, it } from 'vitest';
import { sqliteDialect } from '../src/core/dialect.js';

describe('sqliteDialect.quoteIdent', () => {
  it('wraps a name in double quotes', () => {
    expect(sqliteDialect.quoteIdent('customers')).toBe('"customers"');
  });

  it('doubles quotes inside the name so it cannot break out', () => {
    expect(sqliteDialect.quoteIdent('a"; DROP TABLE x; --')).toBe('"a""; DROP TABLE x; --"');
  });
});
