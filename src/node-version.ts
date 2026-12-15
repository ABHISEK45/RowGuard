/** The oldest Node.js major version RowGuard supports (node:sqlite is stable enough from 24). */
export const MIN_NODE_MAJOR = 24;

/**
 * Returns an error message when this Node.js version is too old, or undefined when it is fine.
 * `version` is a value like process.versions.node, e.g. "22.13.1".
 * This file must not import anything, so it can run before the rest of RowGuard loads.
 */
export function nodeVersionProblem(version: string): string | undefined {
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  if (Number.isNaN(major) || major >= MIN_NODE_MAJOR) return undefined;
  return `RowGuard needs Node ${MIN_NODE_MAJOR} or newer (you have ${version})`;
}
