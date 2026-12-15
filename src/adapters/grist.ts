import { sqliteDialect } from '../core/dialect.js';
import { RowGuardError, type Row, type SourceAdapter, type SqlParam } from '../core/types.js';

export interface GristOptions {
  /** Base address of the Grist site, e.g. https://docs.getgrist.com */
  server: string;
  docId: string;
  apiKey: string;
  /** Replaceable in tests; defaults to the built-in fetch. */
  fetch?: typeof fetch;
  /** Give up on a request after this long. */
  timeoutMs?: number;
}

/** Shapes of the parts of Grist's REST responses that we read. */
interface TablesResponse {
  tables: Array<{ id: string }>;
}
interface ColumnsResponse {
  columns: Array<{ id: string; fields?: { type?: string } }>;
}
interface SqlResponse {
  records: Array<{ fields: Row }>;
}

/**
 * Grist adds internal columns to every table. They are not user data,
 * so RowGuard hides them from column lists and from reported rows.
 */
export function isGristInternalColumn(name: string): boolean {
  return name === 'manualSort' || name.startsWith('gristHelper_');
}

/**
 * Reads a Grist document through its REST API.
 * Queries go to POST /api/docs/{docId}/sql, which only accepts a single SELECT
 * and cannot modify the document. Grist runs them on SQLite, so the dialect is SQLite.
 */
export class GristAdapter implements SourceAdapter {
  readonly dialect = sqliteDialect;
  readonly #base: string;
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  /** Column types per table ("Text", "Ref:Customers", ...), filled by listColumns. */
  readonly #columnTypes = new Map<string, Map<string, string>>();

  constructor(options: GristOptions) {
    this.#base = `${options.server.replace(/\/+$/, '')}/api/docs/${encodeURIComponent(options.docId)}`;
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? 30_000;
  }

  async listTables(): Promise<string[]> {
    const body = await this.#request<TablesResponse>('GET', '/tables');
    return body.tables.map((table) => table.id);
  }

  async listColumns(table: string): Promise<string[]> {
    const body = await this.#request<ColumnsResponse>('GET', `/tables/${encodeURIComponent(table)}/columns`, undefined, {
      notFound: `Table not found: ${table}`,
    });
    const columns = body.columns.filter((column) => !isGristInternalColumn(column.id));
    this.#columnTypes.set(table, new Map(columns.map((column) => [column.id, column.fields?.type ?? 'Any'])));
    // Every Grist table has a row id column called "id"; the columns endpoint does not list it.
    return ['id', ...columns.map((column) => column.id)];
  }

  /**
   * Grist stores a blank reference as 0 (row ids start at 1), so 0 in a Ref column means empty.
   * Blank Text is '' (already treated as empty) and blank numbers are 0, which cannot be told
   * apart from a real zero, so they get no blank value.
   */
  async blankValue(table: string, column: string): Promise<SqlParam | undefined> {
    if (!this.#columnTypes.has(table)) await this.listColumns(table);
    const type = this.#columnTypes.get(table)?.get(column);
    return type?.startsWith('Ref:') ? 0 : undefined;
  }

  async query(sql: string, params: readonly SqlParam[]): Promise<Row[]> {
    const args = params.map((param) => (typeof param === 'bigint' ? Number(param) : param));
    const body = await this.#request<SqlResponse>('POST', '/sql', { sql, args });
    return body.records.map((record) => withoutInternalColumns(record.fields));
  }

  async close(): Promise<void> {
    // Nothing to release: every request is independent.
  }

  /** Send one request and return the parsed JSON body, or throw a readable error. */
  async #request<T>(method: 'GET' | 'POST', path: string, payload?: unknown, messages: { notFound?: string } = {}): Promise<T> {
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${this.#apiKey}`,
        Accept: 'application/json',
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      signal: AbortSignal.timeout(this.#timeoutMs),
    };
    if (payload !== undefined) init.body = JSON.stringify(payload);

    let response: Response;
    try {
      response = await this.#fetch(`${this.#base}${path}`, init);
    } catch (error) {
      const reason = error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : (error as Error).message;
      throw new RowGuardError(`Could not reach Grist (${method} ${path}): ${reason}`);
    }

    if (!response.ok) {
      const detail = await errorDetail(response);
      if (response.status === 401 || response.status === 403) {
        throw new RowGuardError(`Grist refused access (HTTP ${response.status}): check the API key and that it can read this document${detail}`);
      }
      if (response.status === 404) {
        throw new RowGuardError(messages.notFound ?? `Grist document not found (HTTP 404)${detail}`);
      }
      throw new RowGuardError(`Grist request failed (HTTP ${response.status}, ${method} ${path})${detail}`);
    }
    return (await response.json()) as T;
  }
}

function withoutInternalColumns(fields: Row): Row {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => !isGristInternalColumn(name)));
}

/** Grist puts the reason in {"error": "..."}; show it if there is one. */
async function errorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === 'string' ? `: ${body.error}` : '';
  } catch {
    return '';
  }
}
