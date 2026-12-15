import { afterAll, describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../src/adapters/sqlite.js';
import { parseRulesFile } from '../src/core/parse.js';
import { runRules } from '../src/core/run.js';
import { formatJson } from '../src/report/json.js';
import { formatTable, formatText } from '../src/report/text.js';
import { makeDb } from './helpers/db.js';

const adapter = new SqliteAdapter(
  makeDb(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT);
    INSERT INTO customers VALUES (1, 'a@x.com'), (2, 'a@x.com'), (3, 'c@x.com');
    CREATE TABLE products (id INTEGER PRIMARY KEY, price REAL);
    INSERT INTO products VALUES (1, 5), (2, -1), (3, -2), (4, -3);
  `),
);
afterAll(() => adapter.close());

const { rules } = parseRulesFile(`
version: 1
source: { type: sqlite, path: unused.db }
rules:
  - { name: ids are unique, type: unique, table: customers, columns: [id] }
  - name: emails are unique
    type: unique
    table: customers
    columns: [email]
    description: One account per person
  - { name: prices are not negative, type: range, table: products, column: price, min: 0, severity: warn }
  - { name: broken custom check, type: custom_sql, sql: "SELECT nope FROM customers" }
`);

describe('runRules', () => {
  it('gives each rule a status, a count and sample rows', async () => {
    const summary = await runRules(rules, adapter);
    expect(summary.results.map((r) => [r.status, r.failingCount])).toEqual([
      ['pass', 0],
      ['fail', 1],
      ['warn', 3],
      ['error', 0],
    ]);
    expect(summary.results[1]?.sampleRows).toEqual([{ email: 'a@x.com', duplicate_count: 2 }]);
    expect(summary.results[3]?.error).toMatch(/no such column: nope/);
    expect(summary.counts).toEqual({ pass: 1, fail: 1, warn: 1, error: 1 });
    expect(summary.ok).toBe(false);
  });

  it('limits sample rows to maxRows but still counts them all', async () => {
    const summary = await runRules(rules, adapter, { maxRows: 2 });
    const warn = summary.results[2];
    expect(warn?.failingCount).toBe(3);
    expect(warn?.sampleRows).toHaveLength(2);
  });

  it('is ok when only warnings fail', async () => {
    const summary = await runRules(rules.slice(0, 1).concat(rules.slice(2, 3)), adapter);
    expect(summary.ok).toBe(true);
  });
});

describe('formatText', () => {
  it('prints a readable report', async () => {
    const summary = await runRules(rules, adapter, { maxRows: 2 });
    const text = formatText(summary);
    expect(text).toBe(
      [
        'RowGuard: 4 rules, 1 passed, 1 failed, 1 warning, 1 error',
        '',
        'PASS   ids are unique',
        'FAIL   emails are unique  (1 row)',
        '        Why: One account per person',
        '        email   | duplicate_count',
        '        --------+----------------',
        '        a@x.com | 2',
        'WARN   prices are not negative  (3 rows)',
        '        id | price',
        '        ---+------',
        '        2  | -1',
        '        3  | -2',
        '        ... and 1 more',
        'ERROR  broken custom check',
        '        Could not run: SQLite query failed: no such column: nope',
        '',
        'Result: FAILED',
      ].join('\n'),
    );
  });
});

describe('formatTable', () => {
  it('shows NULL, escapes newlines and shortens long text', () => {
    const lines = formatTable([{ a: null, b: 'line1\nline2', c: 'x'.repeat(50) }]);
    expect(lines[2]).toBe(`NULL | line1\\nline2 | ${'x'.repeat(37)}...`);
  });

  it('prints nothing for no rows', () => {
    expect(formatTable([])).toEqual([]);
  });
});

describe('formatJson', () => {
  it('includes status, counts, rows and the SQL that ran', async () => {
    const summary = await runRules(rules, adapter);
    const report = JSON.parse(formatJson(summary)) as {
      ok: boolean;
      summary: Record<string, number>;
      results: Array<Record<string, unknown>>;
    };
    expect(report.ok).toBe(false);
    expect(report.summary).toEqual({ total: 4, pass: 1, fail: 1, warn: 1, error: 1 });
    expect(report.results[2]).toMatchObject({
      name: 'prices are not negative',
      status: 'warn',
      failingCount: 3,
      params: [0],
    });
    expect(report.results[3]?.['error']).toMatch(/nope/);
  });

  it('writes BigInt values as text', () => {
    const json = formatJson({
      ok: true,
      counts: { pass: 0, fail: 0, warn: 0, error: 0 },
      results: [
        {
          rule: { name: 'r', type: 'custom_sql', severity: 'error', sql: 'SELECT 1' },
          status: 'fail',
          failingCount: 1,
          sampleRows: [{ n: 2n ** 70n }],
        },
      ],
    });
    expect(json).toContain('"n": "1180591620717411303424"');
  });
});
