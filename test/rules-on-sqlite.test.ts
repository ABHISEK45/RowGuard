import { afterAll, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../src/adapters/sqlite.js';
import { compileRule } from '../src/core/build-sql.js';
import type { Rule } from '../src/core/schema.js';
import { validateAgainstSource } from '../src/core/validate.js';
import { makeDb } from './helpers/db.js';

// Run the generated SQL against a real SQLite database and check the offending rows.
const adapter = new SqliteAdapter(
  makeDb(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT, name TEXT);
    INSERT INTO customers VALUES
      (1, 'a@x.com', 'Ann'), (2, 'a@x.com', 'Ann B'), (3, NULL, 'Cy'), (4, 'd@x.com', '  '), (5, NULL, 'Ed');
    CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, total REAL);
    INSERT INTO orders VALUES (10, 1, 5.0), (11, 99, 20.0), (12, NULL, -1.0), (13, 2, 20000.0);
  `),
);
afterAll(() => adapter.close());

const run = async (rule: Rule) => {
  const { sql, params } = compileRule(rule, adapter.dialect);
  return adapter.query(sql, params);
};

describe('generated SQL on SQLite', () => {
  it('unique finds the duplicated email and ignores NULLs', async () => {
    const rows = await run({ name: 'u', severity: 'error', type: 'unique', table: 'customers', columns: ['email'] });
    expect(rows).toEqual([{ email: 'a@x.com', duplicate_count: 2 }]);
  });

  it('not_empty finds NULL and blank values', async () => {
    const rows = await run({ name: 'n', severity: 'error', type: 'not_empty', table: 'customers', columns: ['email', 'name'] });
    expect(rows.map((r) => r['id'])).toEqual([3, 4, 5]);
  });

  it('ref_exists finds the order with a missing customer, not the NULL one', async () => {
    const rows = await run({
      name: 'r',
      severity: 'error',
      type: 'ref_exists',
      table: 'orders',
      column: 'customer_id',
      references: { table: 'customers', column: 'id' },
    });
    expect(rows.map((r) => r['id'])).toEqual([11]);
  });

  it('range finds values outside min and max', async () => {
    const rows = await run({ name: 'p', severity: 'error', type: 'range', table: 'orders', column: 'total', min: 0, max: 10000 });
    expect(rows.map((r) => r['id'])).toEqual([12, 13]);
  });

  it('custom_sql runs as written', async () => {
    const rows = await run({ name: 'c', severity: 'error', type: 'custom_sql', sql: 'SELECT id FROM orders WHERE total > 10' });
    expect(rows).toEqual([{ id: 11 }, { id: 13 }]);
  });
});

describe('validateAgainstSource', () => {
  it('passes when every table and column exists', async () => {
    await expect(
      validateAgainstSource(
        [
          { name: 'a', severity: 'error', type: 'unique', table: 'customers', columns: ['email'] },
          { name: 'b', severity: 'error', type: 'ref_exists', table: 'orders', column: 'customer_id', references: { table: 'customers', column: 'id' } },
        ],
        adapter,
      ),
    ).resolves.toBeUndefined();
  });

  it('lists every missing table and column', async () => {
    await expect(
      validateAgainstSource(
        [
          { name: 'a', severity: 'error', type: 'unique', table: 'customers', columns: ['emial'] },
          { name: 'b', severity: 'error', type: 'range', table: 'ordrs', column: 'total', min: 0 },
          { name: 'c', severity: 'error', type: 'ref_exists', table: 'orders', column: 'customer_id', references: { table: 'customers', column: 'uid' } },
        ],
        adapter,
      ),
    ).rejects.toThrow(
      'Rules do not match the data source:\n  - Rule "a": no column "emial" in table "customers"\n  - Rule "b": no table "ordrs"\n  - Rule "c": no column "uid" in table "customers"',
    );
  });
});
