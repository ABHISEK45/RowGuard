// Entry point for the GitHub Action. GitHub runs dist/index.js (this file, bundled).
import { appendFileSync } from 'node:fs';
import { actionArgs, summaryMarkdown, type Env } from './action/inputs.js';
import { main } from './main.js';

async function runAction(env: Env): Promise<number> {
  let report = '';
  const code = await main(actionArgs(env), {
    stdout: (text) => {
      report += text;
      process.stdout.write(text);
    },
    stderr: (text) => {
      report += text;
      // "::error::" makes GitHub show the message as a red annotation on the run.
      process.stdout.write(`::error title=RowGuard::${text.trim().replaceAll('\n', '%0A')}\n`);
    },
    env,
    cwd: env['GITHUB_WORKSPACE'] ?? process.cwd(),
  });

  if (code === 1) process.stdout.write('::error title=RowGuard::One or more data rules failed\n');
  const summaryFile = env['GITHUB_STEP_SUMMARY'];
  if (summaryFile) appendFileSync(summaryFile, summaryMarkdown(report, code));
  const outputFile = env['GITHUB_OUTPUT'];
  if (outputFile) appendFileSync(outputFile, `passed=${code === 0}\nexit-code=${code}\n`);
  return code;
}

process.exitCode = await runAction(process.env);
