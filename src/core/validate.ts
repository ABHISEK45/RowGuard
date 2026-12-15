import type { Rule } from './schema.js';
import { RowGuardError, type SourceAdapter } from './types.js';

/**
 * Check that every table and column named in the rules exists in the source,
 * before any rule runs. Catches typos like "emial" with a clear message.
 * custom_sql rules are not checked here; the source reports their errors.
 */
export async function validateAgainstSource(rules: readonly Rule[], adapter: SourceAdapter): Promise<void> {
  const tables = new Set(await adapter.listTables());
  const columnCache = new Map<string, Set<string>>();
  const problems: string[] = [];

  const columnsOf = async (table: string): Promise<Set<string>> => {
    let columns = columnCache.get(table);
    if (!columns) {
      columns = new Set(await adapter.listColumns(table));
      columnCache.set(table, columns);
    }
    return columns;
  };

  const need = async (rule: Rule, table: string, columns: readonly string[]): Promise<void> => {
    if (!tables.has(table)) {
      problems.push(`Rule "${rule.name}": no table "${table}"`);
      return;
    }
    const existing = await columnsOf(table);
    for (const column of columns) {
      if (!existing.has(column)) problems.push(`Rule "${rule.name}": no column "${column}" in table "${table}"`);
    }
  };

  for (const rule of rules) {
    switch (rule.type) {
      case 'unique':
      case 'not_empty':
        await need(rule, rule.table, rule.columns);
        break;
      case 'ref_exists':
        await need(rule, rule.table, [rule.column]);
        await need(rule, rule.references.table, [rule.references.column]);
        break;
      case 'range':
        await need(rule, rule.table, [rule.column]);
        break;
      case 'custom_sql':
        break;
    }
  }

  if (problems.length > 0) {
    throw new RowGuardError(`Rules do not match the data source:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
}
