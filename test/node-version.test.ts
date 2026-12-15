import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_NODE_MAJOR, nodeVersionProblem } from '../src/node-version.js';

describe('nodeVersionProblem', () => {
  it('rejects Node versions older than 24 with a clear message', () => {
    expect(nodeVersionProblem('22.13.1')).toBe('RowGuard needs Node 24 or newer (you have 22.13.1)');
    expect(nodeVersionProblem('20.0.0')).toBe('RowGuard needs Node 24 or newer (you have 20.0.0)');
    expect(nodeVersionProblem('23.11.0')).toMatch(/needs Node 24/);
  });

  it('accepts Node 24 and newer', () => {
    expect(nodeVersionProblem('24.0.0')).toBeUndefined();
    expect(nodeVersionProblem('24.24.0')).toBeUndefined();
    expect(nodeVersionProblem('26.1.0')).toBeUndefined();
  });

  it('matches the engines field in package.json', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { engines: { node: string } };
    expect(pkg.engines.node).toBe(`>=${MIN_NODE_MAJOR}`);
  });
});
