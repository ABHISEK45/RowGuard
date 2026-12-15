import type { Rule } from './schema.js';
import { RowGuardError, type Dialect, type SqlParam } from './types.js';

/** A rule turned into SQL, ready for the runner. */
export interface CompiledRule {
  name: string;
  type: Rule['type'];
  severity: 'error' | 'warn';
  description?: string;
  /** A single SELECT that returns the rows breaking the rule. */
  sql: string;
  /** Values for the `?` placeholders in `sql`, in order. */
  params: SqlParam[];
}

/** Turn one rule into a SELECT that returns its offending rows. */
export function compileRule(rule: Rule, dialect: Dialect): CompiledRule {
  const q = (name: string): string => dialect.quoteIdent(name);
  const { sql, params } = buildQuery(rule, q);
  const compiled: CompiledRule = { name: rule.name, type: rule.type, severity: rule.severity, sql, params };
  if (rule.description !== undefined) compiled.description = rule.description;
  return compiled;
}

function buildQuery(rule: Rule, q: (name: string) => string): { sql: string; params: SqlParam[] } {
  switch (rule.type) {
    case 'unique': {
      const cols = rule.columns.map(q).join(', ');
      const notNull = rule.columns.map((c) => `${q(c)} IS NOT NULL`).join(' AND ');
      return {
        sql: [
          `SELECT ${cols}, COUNT(*) AS duplicate_count`,
          `FROM ${q(rule.table)}`,
          `WHERE ${notNull}`,
          `GROUP BY ${cols}`,
          `HAVING COUNT(*) > 1`,
        ].join('\n'),
        params: [],
      };
    }

    case 'not_empty': {
      const conditions = rule.columns.map((c) => `${q(c)} IS NULL OR TRIM(${q(c)}) = ''`).join('\n   OR ');
      return { sql: `SELECT *\nFROM ${q(rule.table)}\nWHERE ${conditions}`, params: [] };
    }

    case 'ref_exists':
      return {
        sql: [
          `SELECT o.*`,
          `FROM ${q(rule.table)} AS o`,
          `WHERE o.${q(rule.column)} IS NOT NULL`,
          `  AND NOT EXISTS (`,
          `    SELECT 1 FROM ${q(rule.references.table)} AS r`,
          `    WHERE r.${q(rule.references.column)} = o.${q(rule.column)}`,
          `  )`,
        ].join('\n'),
        params: [],
      };

    case 'range': {
      const conditions: string[] = [];
      const params: SqlParam[] = [];
      if (rule.min !== undefined) {
        conditions.push(`${q(rule.column)} < ?`);
        params.push(rule.min);
      }
      if (rule.max !== undefined) {
        conditions.push(`${q(rule.column)} > ?`);
        params.push(rule.max);
      }
      return { sql: `SELECT *\nFROM ${q(rule.table)}\nWHERE ${conditions.join(' OR ')}`, params };
    }

    case 'custom_sql':
      return { sql: checkSingleSelect(rule.sql, rule.name), params: [] };

    default: {
      // If a new rule type is added to the schema but not here, this line stops compiling.
      const unhandled: never = rule;
      throw new Error(`Unhandled rule: ${JSON.stringify(unhandled)}`);
    }
  }
}

/**
 * A friendly early check that custom SQL is one SELECT (or WITH ... SELECT).
 * It is NOT the security boundary: every source is opened read-only.
 * Returns the SQL with comments and surrounding whitespace removed.
 */
export function checkSingleSelect(sql: string, ruleName: string): string {
  const withoutComments = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .trim();
  if (!/^(select|with)\b/i.test(withoutComments)) {
    throw new RowGuardError(`Rule "${ruleName}": custom_sql must start with SELECT or WITH`);
  }
  if (withoutComments.includes(';')) {
    throw new RowGuardError(`Rule "${ruleName}": custom_sql must be a single statement with no ";"`);
  }
  return withoutComments;
}
