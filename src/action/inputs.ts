// Pure helpers for the GitHub Action, kept apart from the entry point so tests can import them.

export type Env = Record<string, string | undefined>;

/** GitHub passes each `with:` input as an environment variable INPUT_<NAME>. */
export function getInput(env: Env, name: string): string {
  return (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
}

/** Turn the action's inputs into `rowguard check` arguments. */
export function actionArgs(env: Env): string[] {
  const rules = getInput(env, 'rules') || 'rowguard.yml';
  const args = ['check', rules];
  const format = getInput(env, 'format');
  if (format) args.push('--format', format);
  const maxRows = getInput(env, 'max-rows');
  if (maxRows) args.push('--max-rows', maxRows);
  return args;
}

/** Markdown for the job summary page: the report inside a code block. */
export function summaryMarkdown(report: string, exitCode: number): string {
  const verdict = exitCode === 0 ? 'passed' : exitCode === 1 ? 'failed' : 'could not run';
  const fence = '````';
  return `## RowGuard ${verdict}\n\n${fence}text\n${report.trimEnd()}\n${fence}\n`;
}
