# Progress

Design doc: approved 15 Dec 2026 (kept outside the repo; the key decisions are copied below).

## Steps

| # | Step | Status |
| --- | --- | --- |
| 1 | Scaffold: TypeScript strict, ESLint, Vitest, CI, MIT license | Done |
| 2 | SQLite adapter | Done |
| 3 | Rules: schema, parser, SQL builder | Done |
| 4 | Runner and reporter | Done |
| 5 | CLI | Done |
| 6 | Grist adapter | Done |
| 7 | GitHub Action | Done (see self-test workflow) |
| 8 | README with demo | Done |

## Decisions

Agreed in the design review:

- License MIT. Node 24 or newer.
- Rules file: flat list of rules with `version: 1`.
- SQL: SQLite dialect only in v1, behind a small `Dialect` object.
- `custom_sql` safety: every source is opened read-only; RowGuard also rejects anything that is not a single `SELECT`/`WITH` statement.
- No npm publish in v1 (the name `rowguard` is taken on npm). `"private": true` in package.json prevents an accidental publish.
- A failing rule shows 20 sample rows by default; `--max-rows` changes it.
- Grist adapter hides Grist's internal columns (`manualSort`, `gristHelper_*`).

Made while building:

- Step 1: TypeScript 6.0 (typescript-eslint does not support TypeScript 7 yet). `tsc` compiles `src/` to `build/` (not committed).
- Step 1: ES modules (`"type": "module"`), so imports between files end in `.js` even though the files are `.ts`.
- Step 2: SQLite uses Node's built-in `node:sqlite`, opened with `readOnly: true`. Adapter methods are `async` even though `node:sqlite` is synchronous, so SQLite and Grist share one interface.
- Step 2: the `Dialect` object lives in `src/core/dialect.ts`; both SQLite and Grist use `sqliteDialect`.
- Step 3: zod 4 schema in `src/core/schema.ts` is the single source of truth for the rules file; types come from `z.infer`.
- Step 3: unknown fields in the YAML are errors (strict objects), so a typo like `colums` is caught instead of ignored.
- Step 3: `unique` on several columns checks the combination and ignores rows where any listed column is NULL.
- Step 3: before running, every table and column named by a rule is checked against the source (`validateAgainstSource`). `custom_sql` is not checked; the source reports its errors.
- Step 3: `custom_sql` check strips comments, then requires `SELECT`/`WITH` at the start and no `;`. A `;` inside a string literal is also rejected; acceptable for v1.
- Step 4: rules run one after another (not in parallel), which keeps load on Grist low and output order stable.
- Step 4: each rule runs two queries: `SELECT COUNT(*) FROM (rule) AS rowguard_check` and `SELECT * FROM (rule) AS rowguard_check LIMIT ?`. The sample query is skipped when the count is 0.
- Step 4: four statuses: pass, fail (error severity), warn (warn severity, run still passes), error (rule could not run; fails the run). One broken rule does not stop the others.
- Step 4: text report has no colours in v1; cells are cut at 40 characters and newlines shown as `\n`. JSON report includes the SQL and params that ran.
- Step 5: CLI is `rowguard check <rules.yml> [--format text|json] [--max-rows N]`, plus `--help` and `--version`. Built with Node's `util.parseArgs`.
- Step 5: exit codes 0 = all passed, 1 = a rule failed, 2 = RowGuard could not run (bad args, bad file, unknown column, missing database).
- Step 5: a relative SQLite `path` in the rules file is resolved from the rules file's folder, not from where the command is run.
- Step 5: all logic is in `src/main.ts` (`main(argv, io)` returns an exit code); `src/cli.ts` only wires it to the real process. `npm install` builds via `prepare`, so `npx github:ABHISEK45/RowGuard` works without npm publishing.
- Step 6: Grist adapter uses `GET /tables`, `GET /tables/{id}/columns` and `POST /sql` with `{sql, args}`. `listColumns` adds the row id column `id`, which Grist's columns endpoint does not list.
- Step 6: `manualSort` and `gristHelper_*` columns are removed from column lists and from every returned row.
- Step 6: the API key comes from the environment variable named by `api_key_env` (default `GRIST_API_KEY`); it is never read from the rules file.
- Step 6: tests use a fake `fetch` with responses shaped like Grist's API reference; no live Grist test yet (needs an API key and a test document from Abhisek).
- Step 7: the action is a JavaScript action (`runs.using: node24`), bundled with esbuild into `dist/index.js`, which is committed. CI fails if `dist/` is out of date.
- Step 7: inputs `rules` (default `rowguard.yml`), `format`, `max-rows`; outputs `passed` and `exit-code`. The text report is also written to the job summary page, and failures appear as `::error` annotations.
- Step 7: `.github/workflows/action-self-test.yml` runs the action from this repo twice on every push: a passing rules file must succeed, and `demo/rules.yml` (deliberate problems) must fail with exit code 1.
- Step 7: demo data is `demo/shop.sql`; `npm run demo:db` rebuilds `demo/shop.db`, which is committed so the demo works right after cloning.
- Step 8: README shows the real demo output; `test/readme.test.ts` fails if the README and the actual output ever differ.
- Step 8: README says plainly that the Grist adapter is tested only against recorded responses.
- Node version check: `src/cli.ts` checks `process.versions.node` before loading anything else and exits with code 2 and "RowGuard needs Node 24 or newer (you have X)" on older Node. On Node 22, `node:sqlite` prints an ExperimentalWarning; the check runs first, so that warning never appears. The rest of the code is loaded with a dynamic `import()` after the check, because static imports run before any code in the file.
- `docs/LEARNING.md` is kept out of the repository (in `.gitignore`); it was removed from all history on 15 Dec 2026.

## Decided after review

- Grist blank values (decided by Abhisek, 15 Dec 2026): Grist stores blanks as type defaults, not NULL (Text `''`, Ref `0`, Int `0`, Numeric `0.0`; grist-core `sandbox/grist/usertypes.py`). Adapters may implement the optional `blankValue(table, column)`; the Grist adapter returns `0` for `Ref:` columns. `ref_exists` and `unique` skip that value, `not_empty` reports it. Blank Grist numbers stay indistinguishable from 0 and are not treated as empty.

## Next (after v1)

- Test against a live Grist document (needs an API key and a test doc).
- Later features from the design: webhook server, results widget, more adapters, per-rule `where:` filters.

## How to resume

```
npm ci
npm run check   # lint + typecheck + tests
```

Commits go straight to `main` as Abhisek Thakur, with plain messages.
