import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { main, type Io } from '../src/main.js';

// The README shows real output; this test fails if the demo and the README ever disagree.
describe('README demo', () => {
  it('matches what rowguard prints for the demo rules', async () => {
    let out = '';
    const io: Io = { stdout: (t) => (out += t), stderr: (t) => (out += t), env: {}, cwd: process.cwd() };
    const code = await main(['check', 'demo/rules.yml', '--max-rows', '3'], io);

    const readme = readFileSync('README.md', 'utf8');
    const shown = /```text\n(RowGuard: [\s\S]*?)\n```/.exec(readme)?.[1];
    expect(shown).toBeDefined();
    expect(out.trimEnd()).toBe(shown);
    expect(code).toBe(1);
  });
});
