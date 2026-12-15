import { describe, expect, it } from 'vitest';
import { parseRulesFile } from '../src/core/parse.js';

const VALID = `
version: 1
source:
  type: sqlite
  path: ./shop.db
rules:
  - name: customer emails are unique
    table: customers
    type: unique
    columns: [email]
  - name: prices are sane
    table: products
    type: range
    column: price
    min: 0
    severity: warn
`;

describe('parseRulesFile', () => {
  it('parses a valid file and fills in defaults', () => {
    const file = parseRulesFile(VALID);
    expect(file.source).toEqual({ type: 'sqlite', path: './shop.db' });
    expect(file.rules).toHaveLength(2);
    expect(file.rules[0]).toMatchObject({ type: 'unique', severity: 'error', columns: ['email'] });
    expect(file.rules[1]).toMatchObject({ type: 'range', severity: 'warn', min: 0 });
  });

  it('parses a Grist source with the default API key variable', () => {
    const file = parseRulesFile(`
version: 1
source: { type: grist, server: "https://docs.getgrist.com", doc_id: abc123 }
rules:
  - { name: r, type: custom_sql, sql: "SELECT 1 WHERE 0" }
`);
    expect(file.source).toEqual({
      type: 'grist',
      server: 'https://docs.getgrist.com',
      doc_id: 'abc123',
      api_key_env: 'GRIST_API_KEY',
    });
  });

  it('reports invalid YAML with the file name', () => {
    expect(() => parseRulesFile('version: [1', 'rules.yml')).toThrow(/rules\.yml: invalid YAML/);
  });

  it('lists every problem with its path', () => {
    const text = `
version: 2
source: { type: sqlite, path: x.db }
rules:
  - { name: a, type: unique, table: t, columns: [] }
  - { name: b, type: range, table: t, column: c }
  - { name: c, type: banana, table: t }
`;
    let message = '';
    try {
      parseRulesFile(text, 'rules.yml');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('rules.yml has problems');
    expect(message).toContain('version:');
    expect(message).toContain('rules[0].columns: list at least one column');
    expect(message).toContain('rules[1]: give min, max, or both');
    expect(message).toContain('rules[2].type:');
  });

  it('rejects min greater than max', () => {
    const text = `
version: 1
source: { type: sqlite, path: x.db }
rules:
  - { name: a, type: range, table: t, column: c, min: 10, max: 1 }
`;
    expect(() => parseRulesFile(text)).toThrow('min must not be greater than max');
  });

  it('rejects unknown fields, so typos do not pass silently', () => {
    const text = `
version: 1
source: { type: sqlite, path: x.db }
rules:
  - { name: a, type: unique, table: t, colums: [x] }
`;
    expect(() => parseRulesFile(text)).toThrow(/colums/);
  });

  it('rejects duplicate rule names', () => {
    const text = `
version: 1
source: { type: sqlite, path: x.db }
rules:
  - { name: same, type: unique, table: t, columns: [a] }
  - { name: same, type: not_empty, table: t, columns: [a] }
`;
    expect(() => parseRulesFile(text)).toThrow('rules[1].name: duplicate rule name "same"');
  });
});
