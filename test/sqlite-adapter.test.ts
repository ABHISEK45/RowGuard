import { afterEach, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../src/adapters/sqlite.js';
import { makeDb } from './helpers/db.js';

const SETUP = `
  CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT, name TEXT);
  INSERT INTO customers VALUES (1, 'a@x.com', 'Ann'), (2, 'b@x.com', 'Bo'), (3, NULL, 'Cy');
  CREATE VIEW named AS SELECT name FROM customers;
`;

describe('SqliteAdapter', () => {
  let adapter: SqliteAdapter | undefined;
  afterEach(async () => {
    await adapter?.close();
    adapter = undefined;
  });

  it('lists tables and views, sorted', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    expect(await adapter.listTables()).toEqual(['customers', 'named']);
  });

  it('lists the columns of a table in order', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    expect(await adapter.listColumns('customers')).toEqual(['id', 'email', 'name']);
  });

  it('throws a clear error for an unknown table', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    await expect(adapter.listColumns('nope')).rejects.toThrow('Table not found: nope');
  });

  it('runs a query with ? parameters', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    const rows = await adapter.query('SELECT id, name FROM customers WHERE id > ? ORDER BY id', [1]);
    expect(rows).toEqual([
      { id: 2, name: 'Bo' },
      { id: 3, name: 'Cy' },
    ]);
  });

  it('cannot change the data, because the file is opened read-only', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    await expect(adapter.query("INSERT INTO customers VALUES (4, 'd@x.com', 'Di')", [])).rejects.toThrow(
      /readonly/,
    );
    await expect(adapter.query('DELETE FROM customers', [])).rejects.toThrow(/readonly/);
    const rows = await adapter.query('SELECT COUNT(*) AS n FROM customers', []);
    expect(rows).toEqual([{ n: 3 }]);
  });

  it('wraps SQL errors in a readable message', async () => {
    adapter = new SqliteAdapter(makeDb(SETUP));
    await expect(adapter.query('SELECT nope FROM customers', [])).rejects.toThrow(/SQLite query failed: .*nope/);
  });

  it('throws a clear error when the file does not exist', () => {
    expect(() => new SqliteAdapter('/no/such/file.db')).toThrow('SQLite file not found: /no/such/file.db');
  });
});
