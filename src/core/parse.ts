import { readFile } from 'node:fs/promises';
import { parse as parseYaml, YAMLParseError } from 'yaml';
import type { z } from 'zod';
import { rulesFileSchema, type RulesFile } from './schema.js';
import { RowGuardError } from './types.js';

/** Turn the text of a rules file into a checked, typed `RulesFile`. */
export function parseRulesFile(text: string, fileName = 'rules file'): RulesFile {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (error) {
    if (error instanceof YAMLParseError) {
      throw new RowGuardError(`${fileName}: invalid YAML: ${error.message}`);
    }
    throw error;
  }

  const result = rulesFileSchema.safeParse(data);
  if (!result.success) {
    throw new RowGuardError(`${fileName} has problems:\n${formatIssues(result.error.issues)}`);
  }
  return result.data;
}

/** Read a rules file from disk and parse it. */
export async function loadRulesFile(path: string): Promise<RulesFile> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new RowGuardError(`Cannot read rules file: ${path}`);
  }
  return parseRulesFile(text, path);
}

/** One line per problem, e.g. "  - rules[1].columns: list at least one column". */
function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues.map((issue) => `  - ${formatPath(issue.path)}: ${issue.message}`).join('\n');
}

function formatPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return '(top level)';
  return path
    .map((part, index) => (typeof part === 'number' ? `[${part}]` : `${index === 0 ? '' : '.'}${String(part)}`))
    .join('');
}
