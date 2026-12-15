import { columnsNeedingBlanks, compileRule, type CompiledRule } from './build-sql.js';
import type { Rule } from './schema.js';
import type { Row, SourceAdapter, SqlParam } from './types.js';

export const DEFAULT_MAX_ROWS = 20;

/**
 * pass:  the query returned no rows
 * fail:  rows returned and severity is error  (fails the run)
 * warn:  rows returned and severity is warn   (reported, run still passes)
 * error: the rule could not run at all        (fails the run)
 */
export type RuleStatus = 'pass' | 'fail' | 'warn' | 'error';

export interface RuleResult {
  rule: Rule;
  /** Missing only when the rule could not even be turned into SQL. */
  compiled?: CompiledRule;
  status: RuleStatus;
  /** How many offending rows the query returned in total. */
  failingCount: number;
  /** Up to `maxRows` of those rows, to show in the report. */
  sampleRows: Row[];
  /** Why the rule could not run, when status is 'error'. */
  error?: string;
}

export interface RunSummary {
  results: RuleResult[];
  counts: Record<RuleStatus, number>;
  /** True when no rule has status 'fail' or 'error'. */
  ok: boolean;
}

export interface RunOptions {
  maxRows?: number;
}

/** Run every rule against the source, one after another, and collect the results. */
export async function runRules(
  rules: readonly Rule[],
  adapter: SourceAdapter,
  options: RunOptions = {},
): Promise<RunSummary> {
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const results: RuleResult[] = [];
  for (const rule of rules) {
    results.push(await runOne(rule, adapter, maxRows));
  }

  const counts: Record<RuleStatus, number> = { pass: 0, fail: 0, warn: 0, error: 0 };
  for (const result of results) counts[result.status] += 1;
  return { results, counts, ok: counts.fail === 0 && counts.error === 0 };
}

async function runOne(rule: Rule, adapter: SourceAdapter, maxRows: number): Promise<RuleResult> {
  let compiled: CompiledRule | undefined;
  try {
    // Ask the source for blank values other than NULL (only some sources have them).
    const blanks = new Map<string, SqlParam>();
    if (adapter.blankValue) {
      for (const [table, column] of columnsNeedingBlanks(rule)) {
        const blank = await adapter.blankValue(table, column);
        if (blank !== undefined) blanks.set(`${table}.${column}`, blank);
      }
    }
    compiled = compileRule(rule, adapter.dialect, (table, column) => blanks.get(`${table}.${column}`));

    // Wrap the rule's query: one query for the total, one for a few sample rows.
    const countRows = await adapter.query(
      `SELECT COUNT(*) AS failing_count FROM (\n${compiled.sql}\n) AS rowguard_check`,
      compiled.params,
    );
    const failingCount = Number(countRows[0]?.['failing_count'] ?? 0);

    let sampleRows: Row[] = [];
    if (failingCount > 0 && maxRows > 0) {
      sampleRows = await adapter.query(`SELECT * FROM (\n${compiled.sql}\n) AS rowguard_check LIMIT ?`, [
        ...compiled.params,
        maxRows,
      ]);
    }

    const status: RuleStatus = failingCount === 0 ? 'pass' : rule.severity === 'warn' ? 'warn' : 'fail';
    return { rule, compiled, status, failingCount, sampleRows };
  } catch (error) {
    const result: RuleResult = {
      rule,
      status: 'error',
      failingCount: 0,
      sampleRows: [],
      error: error instanceof Error ? error.message : String(error),
    };
    if (compiled) result.compiled = compiled;
    return result;
  }
}
