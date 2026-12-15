import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { sqliteDialect } from '../core/dialect.js';
import { RowGuardError, type Row, type SourceAdapter, type SqlParam } from '../core/types.js';

/**
 * Reads a local SQLite file. The file is opened read-only, so no rule
 * (not even custom SQL) can change the data.
 */
export class SqliteAdapter implements SourceAdapter {
  readonly dialect = sqliteDialect;
  readonly #db: DatabaseSync;

  constructor(path: string) {
    if (!existsSync(path)) {
      throw new RowGuardError(`SQLite file not found: ${path}`);
    }
    this.#db = new DatabaseSync(path, { readOnly: true });
  }

  async listTables(): Promise<string[]> {
    const rows = this.#db
      .prepare(
        `SELECT name FROM sqlite_schema
         WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all();
    return rows.map((row) => String(row['name']));
  }

  async listColumns(table: string): Promise<string[]> {
    const rows = this.#db.prepare('SELECT name FROM pragma_table_info(?)').all(table);
    if (rows.length === 0) {
      throw new RowGuardError(`Table not found: ${table}`);
    }
    return rows.map((row) => String(row['name']));
  }

  async query(sql: string, params: readonly SqlParam[]): Promise<Row[]> {
    try {
      return this.#db.prepare(sql).all(...params);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new RowGuardError(`SQLite query failed: ${message}`);
    }
  }

  async close(): Promise<void> {
    this.#db.close();
  }
}
