import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createAdapter } from './adapters/index.js';
import { loadRulesFile } from './core/parse.js';
import { DEFAULT_MAX_ROWS, runRules } from './core/run.js';
import { RowGuardError, type SourceAdapter } from './core/types.js';
import { validateAgainstSource } from './core/validate.js';
import { formatJson } from './report/json.js';
import { formatText } from './report/text.js';
import { VERSION } from './version.js';

/** Exit codes: 0 all rules passed, 1 a rule failed, 2 RowGuard could not run. */
export const EXIT = { ok: 0, rulesFailed: 1, usage: 2 } as const;

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  env: Record<string, string | undefined>;
  cwd: string;
}

export const HELP = `Usage: rowguard check <rules.yml> [options]

Run the data-quality rules in a YAML file and report the rows that break them.

Options:
  --format <text|json>  Report format (default: text)
  --max-rows <n>        Sample rows shown per failing rule (default: ${DEFAULT_MAX_ROWS})
  -h, --help            Show this help
  -v, --version         Show the version

Exit codes: 0 all rules passed, 1 a rule failed, 2 RowGuard could not run.`;

/** The whole command line program, as a function that returns an exit code (easy to test). */
export async function main(argv: readonly string[], io: Io): Promise<number> {
  try {
    return await runCommand(argv, io);
  } catch (error) {
    if (error instanceof RowGuardError) {
      io.stderr(`rowguard: ${error.message}\n`);
      return EXIT.usage;
    }
    throw error;
  }
}

async function runCommand(argv: readonly string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        format: { type: 'string', default: 'text' },
        'max-rows': { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (error) {
    throw new RowGuardError(`${(error as Error).message}\n\n${HELP}`);
  }
  const { values, positionals } = parsed;

  if (values.help) {
    io.stdout(`${HELP}\n`);
    return EXIT.ok;
  }
  if (values.version) {
    io.stdout(`${VERSION}\n`);
    return EXIT.ok;
  }

  const [command, rulesPath, ...extra] = positionals;
  if (command !== 'check' || rulesPath === undefined || extra.length > 0) {
    throw new RowGuardError(`expected: rowguard check <rules.yml>\n\n${HELP}`);
  }

  const format = values.format;
  if (format !== 'text' && format !== 'json') {
    throw new RowGuardError(`--format must be text or json, got "${format}"`);
  }
  const maxRows = parseMaxRows(values['max-rows']);

  const fullPath = resolve(io.cwd, rulesPath);
  const file = await loadRulesFile(fullPath);
  const adapter: SourceAdapter = createAdapter(file.source, { baseDir: dirname(fullPath), env: io.env });
  try {
    await validateAgainstSource(file.rules, adapter);
    const summary = await runRules(file.rules, adapter, { maxRows });
    io.stdout(`${format === 'json' ? formatJson(summary) : formatText(summary)}\n`);
    return summary.ok ? EXIT.ok : EXIT.rulesFailed;
  } finally {
    await adapter.close();
  }
}

function parseMaxRows(value: string | undefined): number {
  if (value === undefined) return DEFAULT_MAX_ROWS;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new RowGuardError(`--max-rows must be a whole number of 0 or more, got "${value}"`);
  }
  return n;
}
