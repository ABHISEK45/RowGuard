import { describe, expect, it } from 'vitest';
import { createAdapter } from '../src/adapters/index.js';
import { GristAdapter, isGristInternalColumn } from '../src/adapters/grist.js';
import { runRules } from '../src/core/run.js';
import { parseRulesFile } from '../src/core/parse.js';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fake fetch: answers from a table of routes and records every request. */
function fakeFetch(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({
      url,
      method,
      headers: init?.headers as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const route = routes[`${method} ${url}`];
    if (!route) return new Response(JSON.stringify({ error: 'no route' }), { status: 500 });
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  };
  return { fn: fn as typeof fetch, calls };
}

const BASE = 'https://grist.example.com/api/docs/doc1';
const adapterWith = (f: typeof fetch) =>
  new GristAdapter({ server: 'https://grist.example.com/', docId: 'doc1', apiKey: 'secret', fetch: f });

// Shapes as in Grist's API reference: GET /tables, GET /tables/{id}/columns, POST /sql.
const ROUTES = {
  [`GET ${BASE}/tables`]: { body: { tables: [{ id: 'Customers', fields: {} }, { id: 'Orders', fields: {} }] } },
  [`GET ${BASE}/tables/Customers/columns`]: {
    body: { columns: [{ id: 'Email', fields: { type: 'Text' } }, { id: 'Name', fields: { type: 'Text' } }] },
  },
  [`GET ${BASE}/tables/Nope/columns`]: { status: 404, body: { error: 'Table not found "Nope"' } },
};

describe('GristAdapter', () => {
  it('lists tables', async () => {
    const { fn, calls } = fakeFetch(ROUTES);
    expect(await adapterWith(fn).listTables()).toEqual(['Customers', 'Orders']);
    expect(calls[0]?.headers['Authorization']).toBe('Bearer secret');
  });

  it('lists columns with the row id first', async () => {
    const { fn } = fakeFetch(ROUTES);
    expect(await adapterWith(fn).listColumns('Customers')).toEqual(['id', 'Email', 'Name']);
  });

  it('hides internal columns even if Grist lists them', async () => {
    const { fn } = fakeFetch({
      [`GET ${BASE}/tables/T/columns`]: {
        body: { columns: [{ id: 'manualSort' }, { id: 'A' }, { id: 'gristHelper_Display' }] },
      },
    });
    expect(await adapterWith(fn).listColumns('T')).toEqual(['id', 'A']);
  });

  it('reports an unknown table clearly', async () => {
    const { fn } = fakeFetch(ROUTES);
    await expect(adapterWith(fn).listColumns('Nope')).rejects.toThrow('Table not found: Nope');
  });

  it('sends SQL and parameters to POST /sql and strips internal columns from rows', async () => {
    const { fn, calls } = fakeFetch({
      [`POST ${BASE}/sql`]: {
        body: {
          statement: 'SELECT ...',
          records: [{ fields: { id: 3, Email: '', manualSort: 3, gristHelper_Display: 'x' } }],
        },
      },
    });
    const rows = await adapterWith(fn).query('SELECT * FROM "Customers" WHERE "Price" < ?', [0, 10n]);
    expect(rows).toEqual([{ id: 3, Email: '' }]);
    expect(calls[0]?.body).toEqual({ sql: 'SELECT * FROM "Customers" WHERE "Price" < ?', args: [0, 10] });
    expect(calls[0]?.headers['Content-Type']).toBe('application/json');
  });

  it('explains a rejected API key', async () => {
    const { fn } = fakeFetch({ [`GET ${BASE}/tables`]: { status: 401, body: { error: 'Unauthorized' } } });
    await expect(adapterWith(fn).listTables()).rejects.toThrow(
      'Grist refused access (HTTP 401): check the API key and that it can read this document: Unauthorized',
    );
  });

  it('explains a missing document', async () => {
    const { fn } = fakeFetch({ [`GET ${BASE}/tables`]: { status: 404, body: { error: 'document not found' } } });
    await expect(adapterWith(fn).listTables()).rejects.toThrow('Grist document not found (HTTP 404): document not found');
  });

  it("passes on Grist's message for a bad query", async () => {
    const { fn } = fakeFetch({ [`POST ${BASE}/sql`]: { status: 400, body: { error: 'SQLITE_ERROR: no such column: nope' } } });
    await expect(adapterWith(fn).query('SELECT nope FROM T', [])).rejects.toThrow(
      'Grist request failed (HTTP 400, POST /sql): SQLITE_ERROR: no such column: nope',
    );
  });

  it('reports a network failure or timeout', async () => {
    const failing = (async () => {
      throw Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    }) as typeof fetch;
    await expect(adapterWith(failing).listTables()).rejects.toThrow('Could not reach Grist (GET /tables): timed out');
  });

  it('works with the runner end to end', async () => {
    const { fn, calls } = fakeFetch({
      ...ROUTES,
      [`POST ${BASE}/sql`]: { body: { records: [{ fields: { failing_count: 0 } }] } },
    });
    const { rules } = parseRulesFile(`
version: 1
source: { type: grist, server: "https://grist.example.com", doc_id: doc1 }
rules:
  - { name: emails unique, type: unique, table: Customers, columns: [Email] }
`);
    const summary = await runRules(rules, adapterWith(fn));
    expect(summary.ok).toBe(true);
    expect(calls.at(-1)?.body).toMatchObject({ sql: expect.stringContaining('FROM "Customers"') });
  });
});

describe('isGristInternalColumn', () => {
  it('matches manualSort and gristHelper_ columns only', () => {
    expect(['manualSort', 'gristHelper_Display2', 'Email', 'manual'].map(isGristInternalColumn)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('createAdapter for grist', () => {
  const source = { type: 'grist', server: 'https://g.example.com', doc_id: 'd', api_key_env: 'MY_KEY' } as const;

  it('needs the API key in the named environment variable', () => {
    expect(() => createAdapter(source, { baseDir: '.', env: {} })).toThrow(
      'Set the MY_KEY environment variable to your Grist API key',
    );
  });

  it('creates a Grist adapter when the key is set', () => {
    expect(createAdapter(source, { baseDir: '.', env: { MY_KEY: 'k' } })).toBeInstanceOf(GristAdapter);
  });
});
