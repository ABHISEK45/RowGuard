import { describe, expect, it } from 'vitest';
import { actionArgs, getInput, summaryMarkdown } from '../src/action/inputs.js';

describe('action inputs', () => {
  it('reads INPUT_ variables, trimmed', () => {
    expect(getInput({ INPUT_RULES: '  data/rules.yml ' }, 'rules')).toBe('data/rules.yml');
    expect(getInput({}, 'rules')).toBe('');
  });

  it('builds check arguments from the inputs', () => {
    expect(actionArgs({ INPUT_RULES: 'r.yml', INPUT_FORMAT: 'json', 'INPUT_MAX-ROWS': '5' })).toEqual([
      'check',
      'r.yml',
      '--format',
      'json',
      '--max-rows',
      '5',
    ]);
  });

  it('defaults the rules file to rowguard.yml', () => {
    expect(actionArgs({})).toEqual(['check', 'rowguard.yml']);
  });
});

describe('summaryMarkdown', () => {
  it('puts the report in a code block under a verdict heading', () => {
    expect(summaryMarkdown('Result: PASSED\n', 0)).toBe('## RowGuard passed\n\n````text\nResult: PASSED\n````\n');
    expect(summaryMarkdown('x', 1)).toMatch(/^## RowGuard failed/);
    expect(summaryMarkdown('x', 2)).toMatch(/^## RowGuard could not run/);
  });
});
