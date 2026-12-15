import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { EXIT, main, type Io } from '../src/main.js';
import { MIN_NODE_MAJOR, nodeVersionProblem } from '../src/node-version.js';
import { makeDb } from './helpers/db.js';

/** A fake terminal that remembers what was printed. */
function fakeIo(cwd: string): Io & { out: string; err: string } {
  const io = {
    out: '',
    err: '',
    env: {},
    cwd,
    stdout: (text: string) => {
      io.out += text;
    },
    stderr: (text: string) => {
      io.err += text;
    },
  };
  return io;
}

/** A folder holding shop.db and a rules file that points at it with a relative path. */
function project(rulesBody: string): string {
  const dbPath = makeDb(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT);
    INSERT INTO customers VALUES (1, 'a@x.com'), (2, 'a@x.com'), (3, NULL);
  `);
  const dir = mkdtempSync(join(tmpdir(), 'rowguard-cli-'));
  execFileSync('cp', [dbPath, join(dir, 'shop.db')]);
  writeFileSync(join(dir, 'rules.yml'), `version: 1\nsource: { type: sqlite, path: ./shop.db }\nrules:\n${rulesBody}`);
  return dir;
}

const PASSING = '  - { name: ids are unique, type: unique, table: customers, columns: [id] }\n';
const FAILING = '  - { name: emails are unique, type: unique, table: customers, columns: [email] }\n';

describe('main (in process)', () => {
  it('exits 0 and prints PASSED when every rule passes', async () => {
    const io = fakeIo(project(PASSING));
    expect(await main(['check', 'rules.yml'], io)).toBe(EXIT.ok);
    expect(io.out).toContain('PASS   ids are unique');
    expect(io.out).toContain('Result: PASSED');
  });

  it('exits 1 when a rule fails', async () => {
    const io = fakeIo(project(PASSING + FAILING));
    expect(await main(['check', 'rules.yml'], io)).toBe(EXIT.rulesFailed);
    expect(io.out).toContain('FAIL   emails are unique  (1 row)');
  });

  it('prints JSON with --format json', async () => {
    const io = fakeIo(project(FAILING));
    await main(['check', 'rules.yml', '--format', 'json', '--max-rows', '0'], io);
    const report = JSON.parse(io.out) as { ok: boolean; results: Array<{ sampleRows: unknown[] }> };
    expect(report.ok).toBe(false);
    expect(report.results[0]?.sampleRows).toEqual([]);
  });

  it('exits 2 with a readable message for a missing rules file', async () => {
    const io = fakeIo(tmpdir());
    expect(await main(['check', 'nope.yml'], io)).toBe(EXIT.usage);
    expect(io.err).toMatch(/^rowguard: Cannot read rules file: .*nope\.yml\n$/);
  });

  it('exits 2 when a rule names a column that does not exist', async () => {
    const io = fakeIo(project('  - { name: typo, type: not_empty, table: customers, columns: [emial] }\n'));
    expect(await main(['check', 'rules.yml'], io)).toBe(EXIT.usage);
    expect(io.err).toContain('no column "emial" in table "customers"');
  });

  it('exits 2 for bad arguments', async () => {
    for (const args of [[], ['check'], ['run', 'x.yml'], ['check', 'a', 'b'], ['check', 'x.yml', '--format', 'xml'], ['check', 'x.yml', '--max-rows', '-1'], ['--nope']]) {
      const io = fakeIo(tmpdir());
      expect(await main(args, io)).toBe(EXIT.usage);
      expect(io.err).toMatch(/^rowguard: /);
    }
  });

  it('prints help and version', async () => {
    const help = fakeIo(tmpdir());
    expect(await main(['--help'], help)).toBe(EXIT.ok);
    expect(help.out).toContain('Usage: rowguard check <rules.yml>');
    const version = fakeIo(tmpdir());
    await main(['-v'], version);
    expect(version.out).toMatch(/^\d+\.\d+\.\d+\n$/);
  });
});

/** True when the Node running these tests is older than RowGuard supports. */
const TOO_OLD_NODE = nodeVersionProblem(process.versions.node) !== undefined;

describe('rowguard command (built, real process)', () => {
  beforeAll(() => {
    execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
  }, 60_000);

  // The CLI refuses to run below Node 24, so this test only makes sense on Node 24+ (as in CI).
  it.skipIf(TOO_OLD_NODE)(`runs from the command line with the right exit code (needs Node ${MIN_NODE_MAJOR}+)`, () => {
    const dir = project(PASSING + FAILING);
    const result = spawnSync(process.execPath, [join(process.cwd(), 'build/cli.js'), 'check', 'rules.yml'], {
      cwd: dir,
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('RowGuard: 2 rules, 1 passed, 1 failed');
    expect(result.stderr).toBe('');
  });

  // Pretend to be Node 22 by overriding process.versions.node before cli.ts runs,
  // using Node's --import to load a one-line setup module first. No real Node 22 needed.
  it('exits 2 with a clear message on Node older than 24, and prints nothing else', () => {
    const fake = 'data:text/javascript,Object.defineProperty(process.versions,"node",{value:"22.13.1"})';
    const result = spawnSync(process.execPath, ['--import', fake, 'build/cli.js', 'check', 'demo/rules.yml'], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toBe('rowguard: RowGuard needs Node 24 or newer (you have 22.13.1)\n');
    expect(result.stdout).toBe('');
  });

  // Runs only on Node older than 24: the real CLI must refuse with a clear message.
  it.runIf(TOO_OLD_NODE)(`refuses to run when Node is older than ${MIN_NODE_MAJOR} (running ${process.versions.node})`, () => {
    const result = spawnSync(process.execPath, ['build/cli.js', 'check', 'demo/rules.yml'], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`RowGuard needs Node ${MIN_NODE_MAJOR} or newer`);
    expect(result.stdout).toBe('');
  });
});
