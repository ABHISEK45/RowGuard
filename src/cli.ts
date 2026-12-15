#!/usr/bin/env node
// The `rowguard` command. All the logic is in main.ts; this file only connects it to the real process.
import { nodeVersionProblem } from './node-version.js';

// Check the Node version before loading the rest: on old Node, loading node:sqlite
// prints a warning or fails, so we stop first with a clear message.
const problem = nodeVersionProblem(process.versions.node);
if (problem) {
  process.stderr.write(`rowguard: ${problem}\n`);
  process.exitCode = 2;
} else {
  // A dynamic import() runs only when this line is reached, unlike an import at the top of the file.
  const { main } = await import('./main.js');
  process.exitCode = await main(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    env: process.env,
    cwd: process.cwd(),
  });
}
