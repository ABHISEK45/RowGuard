import type { Dialect } from './types.js';

/**
 * SQLite rules for names: wrap in double quotes, and double any quote inside.
 * So the name  my"table  becomes  "my""table".
 */
export const sqliteDialect: Dialect = {
  quoteIdent(name: string): string {
    return `"${name.replaceAll('"', '""')}"`;
  },
};
