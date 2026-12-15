import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Create a fresh SQLite file in a temp folder, run `setupSql` in it, return its path. */
export function makeDb(setupSql: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'rowguard-')), 'test.db');
  const db = new DatabaseSync(path);
  db.exec(setupSql);
  db.close();
  return path;
}
