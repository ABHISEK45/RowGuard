import { isAbsolute, resolve } from 'node:path';
import type { Source } from '../core/schema.js';
import { RowGuardError, type SourceAdapter } from '../core/types.js';
import { GristAdapter } from './grist.js';
import { SqliteAdapter } from './sqlite.js';

export interface AdapterContext {
  /** Folder of the rules file; relative paths in `source` start here. */
  baseDir: string;
  /** Environment variables, for secrets such as API keys. */
  env: Record<string, string | undefined>;
}

/** Pick and open the adapter named by the rules file's `source`. */
export function createAdapter(source: Source, context: AdapterContext): SourceAdapter {
  switch (source.type) {
    case 'sqlite': {
      const path = isAbsolute(source.path) ? source.path : resolve(context.baseDir, source.path);
      return new SqliteAdapter(path);
    }
    case 'grist': {
      const apiKey = context.env[source.api_key_env];
      if (!apiKey) {
        throw new RowGuardError(`Set the ${source.api_key_env} environment variable to your Grist API key`);
      }
      return new GristAdapter({ server: source.server, docId: source.doc_id, apiKey });
    }
  }
}
