import { afterAll, describe, expect, it } from 'vitest';
import { GristAdapter } from '../src/adapters/grist.js';
import { SqliteAdapter } from '../src/adapters/sqlite.js';
import { compileRule } from '../src/core/build-sql.js';
import { sqliteDialect } from '../src/core/dialect.js';
import { runRules } from '../src/core/run.js';
import type { SourceAdapter, SqlParam } from '../src/core/types.js';
import { makeDb } from './helpers/db.js';

// Some sources store a blank cell as a value instead of NULL (Grist: 0 in a reference column).
const blankZero = (table: string, column: string): SqlParam | undefined =>
  table === 'Orders' && column === 'Customer' ? 0 : undefined;

describe('compileRule with blank values', () => {
  it('ref_exists skips the blank value', () => {
    const out = compileRule(
      { name: 'r', severity: 'error', type: 'ref_exists', table: 'Orders', column: 'Customer', references: { table: 'Customers', column: 'id' } },
      sqliteDialect,
      blankZero,
    );
    expect(out.sql).toContain('WHERE o."Customer" IS NOT NULL AND o."Customer" <> ?');
    expect(out.params).toEqual([0]);
  });

  it('not_empty reports the blank value as empty', () => {
    const out = compileRule(
      { name: 'n', severity: 'error', type: 'not_empty', table: 'Orders', columns: ['Customer', 'Note'] },
      sqliteDialect,
      blankZero,
    );
    expect(out.sql).toBe(
      `SELECT *\nFROM "Orders"\nWHERE "Customer" IS NULL OR TRIM("Customer") = '' OR "Customer" = ?\n   OR "Note" IS NULL OR TRIM("Note") = ''`,
    );
    expect(out.params).toEqual([0]);
  });

  it('unique ignores the blank value like NULL', () => {
    const out = compileRule({ name: 'u', severity: 'error', type: 'unique', table: 'Orders', columns: ['Customer'] }, sqliteDialect, blankZero);
    expect(out.sql).toContain('WHERE "Customer" IS NOT NULL AND "Customer" <> ?');
    expect(out.params).toEqual([0]);
  });

  it('changes nothing for sources without blank values', () => {
    const out = compileRule(
      { name: 'r', severity: 'error', type: 'ref_exists', table: 'Orders', column: 'Customer', references: { table: 'Customers', column: 'id' } },
      sqliteDialect,
    );
    expect(out.params).toEqual([]);
  });
});

describe('runner uses the adapter blank values', () => {
  // A SQLite file laid out like a Grist document: blank references are 0.
  const sqlite = new SqliteAdapter(
    makeDb(`
      CREATE TABLE Customers (id INTEGER PRIMARY KEY, Name TEXT);
      INSERT INTO Customers VALUES (1, 'Ann'), (2, 'Bo');
      CREATE TABLE Orders (id INTEGER PRIMARY KEY, Customer INTEGER);
      INSERT INTO Orders VALUES (10, 1), (11, 0), (12, 7), (13, 0);
    `),
  );
  afterAll(() => sqlite.close());
  const gristLike: SourceAdapter = {
    dialect: sqlite.dialect,
    listTables: () => sqlite.listTables(),
    listColumns: (t) => sqlite.listColumns(t),
    query: (sql, params) => sqlite.query(sql, params),
    close: async () => undefined,
    blankValue: async (t, c) => blankZero(t, c),
  };

  it('ref_exists flags the real broken reference, not the blanks', async () => {
    const summary = await runRules(
      [{ name: 'r', severity: 'error', type: 'ref_exists', table: 'Orders', column: 'Customer', references: { table: 'Customers', column: 'id' } }],
      gristLike,
    );
    expect(summary.results[0]?.sampleRows).toEqual([{ id: 12, Customer: 7 }]);
  });

  it('not_empty flags the blank references', async () => {
    const summary = await runRules([{ name: 'n', severity: 'error', type: 'not_empty', table: 'Orders', columns: ['Customer'] }], gristLike);
    expect(summary.results[0]?.sampleRows.map((r) => r['id'])).toEqual([11, 13]);
  });
});

describe('GristAdapter.blankValue', () => {
  const columns = {
    columns: [
      { id: 'Customer', fields: { type: 'Ref:Customers' } },
      { id: 'Total', fields: { type: 'Numeric' } },
      { id: 'Note', fields: { type: 'Text' } },
    ],
  };
  let requests = 0;
  const fakeFetch = (async () => {
    requests += 1;
    return new Response(JSON.stringify(columns), { status: 200 });
  }) as typeof fetch;
  const grist = new GristAdapter({ server: 'https://g.example.com', docId: 'd', apiKey: 'k', fetch: fakeFetch });

  it('is 0 for Ref columns and nothing for numbers or text, fetching columns once', async () => {
    expect(await grist.blankValue('Orders', 'Customer')).toBe(0);
    expect(await grist.blankValue('Orders', 'Total')).toBeUndefined();
    expect(await grist.blankValue('Orders', 'Note')).toBeUndefined();
    expect(requests).toBe(1);
  });
});
