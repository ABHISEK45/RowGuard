/**
 * Types shared by every part of RowGuard.
 * The core only talks to data sources through `SourceAdapter`.
 */

/** One row from any source: column name -> value. */
export type Row = Record<string, unknown>;

/** A value that can be sent to a query as a `?` parameter. */
export type SqlParam = string | number | bigint | null;

/** How to write SQL for one database family. */
export interface Dialect {
  /** Wrap a table or column name so it is always read as a name, never as SQL. */
  quoteIdent(name: string): string;
}

/** Everything the core needs from a data source, and nothing more. */
export interface SourceAdapter {
  /** Which SQL dialect this source speaks. */
  readonly dialect: Dialect;
  /** Names of the tables (and views) users can check. */
  listTables(): Promise<string[]>;
  /** Column names of one table. Throws if the table does not exist. */
  listColumns(table: string): Promise<string[]>;
  /**
   * Optional. The value this source stores for a blank cell in this column, when it is
   * not NULL (Grist stores a blank reference as 0). Rules treat it like an empty value.
   */
  blankValue?(table: string, column: string): Promise<SqlParam | undefined>;
  /** Run one read-only SELECT with `?` parameters and return its rows. */
  query(sql: string, params: readonly SqlParam[]): Promise<Row[]>;
  /** Release the connection. */
  close(): Promise<void>;
}

/** An error whose message is meant for the person running RowGuard. */
export class RowGuardError extends Error {
  override name = 'RowGuardError';
}
