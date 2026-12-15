import type { RuleResult, RuleStatus, RunSummary } from '../core/run.js';
import type { Row } from '../core/types.js';

const LABEL: Record<RuleStatus, string> = {
  pass: 'PASS ',
  fail: 'FAIL ',
  warn: 'WARN ',
  error: 'ERROR',
};

const MAX_CELL = 40;

/** A plain-text report for people. */
export function formatText(summary: RunSummary): string {
  const { counts } = summary;
  const total = summary.results.length;
  const lines: string[] = [
    `RowGuard: ${total} ${plural(total, 'rule')}, ${counts.pass} passed, ${counts.fail} failed, ` +
      `${counts.warn} ${plural(counts.warn, 'warning')}, ${counts.error} ${plural(counts.error, 'error')}`,
    '',
  ];

  for (const result of summary.results) {
    lines.push(...formatResult(result));
  }

  lines.push('', summary.ok ? 'Result: PASSED' : 'Result: FAILED');
  return lines.join('\n');
}

function formatResult(result: RuleResult): string[] {
  const head = `${LABEL[result.status]}  ${result.rule.name}`;
  if (result.status === 'pass') return [head];

  if (result.status === 'error') {
    return [head, indent(`Could not run: ${result.error ?? 'unknown error'}`)];
  }

  const lines = [`${head}  (${result.failingCount} ${plural(result.failingCount, 'row')})`];
  if (result.rule.description) lines.push(indent(`Why: ${result.rule.description}`));
  lines.push(...formatTable(result.sampleRows).map(indent));
  const hidden = result.failingCount - result.sampleRows.length;
  if (hidden > 0) lines.push(indent(`... and ${hidden} more`));
  return lines;
}

/** Rows as an aligned table: a header line, a rule line, then one line per row. */
export function formatTable(rows: readonly Row[]): string[] {
  const first = rows[0];
  if (!first) return [];
  const columns = Object.keys(first);
  const cells = rows.map((row) => columns.map((column) => formatCell(row[column])));
  const widths = columns.map((column, i) => Math.max(column.length, ...cells.map((r) => (r[i] ?? '').length)));
  const line = (values: readonly string[]): string =>
    values.map((value, i) => value.padEnd(widths[i] ?? 0)).join(' | ').trimEnd();
  return [line(columns), widths.map((w) => '-'.repeat(w)).join('-+-'), ...cells.map(line)];
}

function formatCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) text = 'NULL';
  else if (typeof value === 'string') text = JSON.stringify(value).slice(1, -1);
  else if (value instanceof Uint8Array) text = `<${value.length} bytes>`;
  else text = String(value);
  return text.length > MAX_CELL ? `${text.slice(0, MAX_CELL - 3)}...` : text;
}

const indent = (line: string): string => `        ${line}`;
const plural = (n: number, word: string): string => (n === 1 ? word : `${word}s`);
