import { describe, expect, it } from 'vitest';
import { checkSingleSelect, compileRule } from '../src/core/build-sql.js';
import { sqliteDialect } from '../src/core/dialect.js';
import type { Rule } from '../src/core/schema.js';

const compile = (rule: Rule) => compileRule(rule, sqliteDialect);

describe('compileRule', () => {
  it('unique: one row per duplicated value, with its count', () => {
    const out = compile({ name: 'u', severity: 'error', type: 'unique', table: 'customers', columns: ['email'] });
    expect(out.sql).toBe(
      'SELECT "email", COUNT(*) AS duplicate_count\nFROM "customers"\nWHERE "email" IS NOT NULL\nGROUP BY "email"\nHAVING COUNT(*) > 1',
    );
    expect(out.params).toEqual([]);
  });

  it('unique: several columns are checked as a combination', () => {
    const out = compile({ name: 'u', severity: 'error', type: 'unique', table: 't', columns: ['a', 'b'] });
    expect(out.sql).toContain('GROUP BY "a", "b"');
    expect(out.sql).toContain('WHERE "a" IS NOT NULL AND "b" IS NOT NULL');
  });

  it('not_empty: NULL or blank text in any listed column', () => {
    const out = compile({ name: 'n', severity: 'error', type: 'not_empty', table: 'customers', columns: ['email', 'name'] });
    expect(out.sql).toBe(
      `SELECT *\nFROM "customers"\nWHERE "email" IS NULL OR TRIM("email") = ''\n   OR "name" IS NULL OR TRIM("name") = ''`,
    );
  });

  it('ref_exists: rows whose value has no match in the other table', () => {
    const out = compile({
      name: 'r',
      severity: 'error',
      type: 'ref_exists',
      table: 'orders',
      column: 'customer_id',
      references: { table: 'customers', column: 'id' },
    });
    expect(out.sql).toBe(
      'SELECT o.*\nFROM "orders" AS o\nWHERE o."customer_id" IS NOT NULL\n  AND NOT EXISTS (\n    SELECT 1 FROM "customers" AS r\n    WHERE r."id" = o."customer_id"\n  )',
    );
  });

  it('range: limits are sent as parameters, not pasted into SQL', () => {
    const out = compile({ name: 'p', severity: 'error', type: 'range', table: 'products', column: 'price', min: 0, max: 10000 });
    expect(out.sql).toBe('SELECT *\nFROM "products"\nWHERE "price" < ? OR "price" > ?');
    expect(out.params).toEqual([0, 10000]);
  });

  it('range: only max', () => {
    const out = compile({ name: 'p', severity: 'error', type: 'range', table: 'p', column: 'x', max: 5 });
    expect(out.sql).toBe('SELECT *\nFROM "p"\nWHERE "x" > ?');
    expect(out.params).toEqual([5]);
  });

  it('custom_sql: passes the SELECT through, trimmed', () => {
    const out = compile({ name: 'c', severity: 'warn', type: 'custom_sql', sql: '  SELECT id FROM t WHERE x = 1\n' });
    expect(out).toEqual({ name: 'c', type: 'custom_sql', severity: 'warn', sql: 'SELECT id FROM t WHERE x = 1', params: [] });
  });

  it('keeps the description', () => {
    const out = compile({ name: 'c', severity: 'error', type: 'custom_sql', sql: 'SELECT 1', description: 'why' });
    expect(out.description).toBe('why');
  });

  it('quotes names, so a strange name cannot inject SQL', () => {
    const out = compile({ name: 'x', severity: 'error', type: 'not_empty', table: 't"; DROP TABLE t; --', columns: ['a'] });
    expect(out.sql).toContain('FROM "t""; DROP TABLE t; --"');
  });
});

describe('checkSingleSelect', () => {
  it('accepts SELECT and WITH, any case, with comments', () => {
    expect(checkSingleSelect('-- note\nselect 1', 'r')).toBe('select 1');
    expect(checkSingleSelect('/* a */ WITH x AS (SELECT 1) SELECT * FROM x', 'r')).toBe('WITH x AS (SELECT 1) SELECT * FROM x');
  });

  it('rejects statements that are not SELECT', () => {
    expect(() => checkSingleSelect('DELETE FROM t', 'r')).toThrow('Rule "r": custom_sql must start with SELECT or WITH');
    expect(() => checkSingleSelect('-- SELECT\nUPDATE t SET a = 1', 'r')).toThrow(/must start with SELECT/);
  });

  it('rejects more than one statement', () => {
    expect(() => checkSingleSelect('SELECT 1; DROP TABLE t', 'r')).toThrow(/single statement/);
    expect(() => checkSingleSelect('SELECT 1;', 'r')).toThrow(/single statement/);
  });
});
