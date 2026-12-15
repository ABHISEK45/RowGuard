import type { RunSummary } from '../core/run.js';

/** A machine-readable report, for scripts and for the later results widget. */
export function formatJson(summary: RunSummary): string {
  const report = {
    ok: summary.ok,
    summary: { total: summary.results.length, ...summary.counts },
    results: summary.results.map((result) => ({
      name: result.rule.name,
      type: result.rule.type,
      severity: result.rule.severity,
      status: result.status,
      description: result.rule.description,
      failingCount: result.failingCount,
      sampleRows: result.sampleRows,
      sql: result.compiled?.sql,
      params: result.compiled?.params,
      error: result.error,
    })),
  };
  // BigInt cannot be written as JSON directly, so write it as text.
  return JSON.stringify(report, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value), 2);
}
