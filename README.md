# RowGuard

Data-quality tests for table data: like unit tests, but for spreadsheets and databases.

You write rules in a YAML file. RowGuard turns each rule into one SQL `SELECT` that returns the rows breaking it, runs it, and reports pass or fail with those rows. A rule passes when its query returns no rows. It runs as a command-line tool and as a GitHub Action that fails the build when a rule fails.

## Demo

The repository includes a small shop database with a few deliberate problems ([demo/shop.sql](demo/shop.sql)) and rules for it ([demo/rules.yml](demo/rules.yml)). With Node 24 or newer:

```sh
npx github:ABHISEK45/RowGuard check demo/rules.yml
```

(From a clone, `npm ci` then `node build/cli.js check demo/rules.yml` does the same. The `npx github:` command and the Action below need the repository to be public.) Output, with `--max-rows 3`:

```text
RowGuard: 8 rules, 2 passed, 5 failed, 1 warning, 0 errors

PASS   customer ids are unique
FAIL   customer emails are unique  (1 row)
        Why: One account per person
        email           | duplicate_count
        ----------------+----------------
        ana@example.com | 2
FAIL   every customer has an email and a name  (2 rows)
        id | email           | name      | country
        ---+-----------------+-----------+--------
        5  | NULL            | Dev Patel | IN
        6  | eva@example.com |           | DE
FAIL   every order belongs to a real customer  (1 row)
        id  | customer_id | product_id | quantity | status  | shipped_at
        ----+-------------+------------+----------+---------+-----------
        103 | 999         | 1          | 1        | pending | NULL
PASS   every order is for a real product
FAIL   prices are between 0 and 1000  (1 row)
        id | sku    | name | price
        ---+--------+------+------
        3  | CAP-01 | Cap  | -4
WARN   quantities are at least 1  (1 row)
        id  | customer_id | product_id | quantity | status  | shipped_at
        ----+-------------+------------+----------+---------+-----------
        104 | 2           | 3          | 0        | shipped | NULL
FAIL   shipped orders have a ship date  (1 row)
        id  | status  | shipped_at
        ----+---------+-----------
        104 | shipped | NULL

Result: FAILED
```

The exit code is 1, because rules failed.

## Rules

A rules file has a `version`, one `source` and a list of `rules`:

```yaml
version: 1

source:
  type: sqlite
  path: ./shop.db        # relative to this file

rules:
  - name: customer emails are unique
    table: customers
    type: unique
    columns: [email]
```

Every rule has a `name` (unique in the file) and a `type`. Optional: `severity` (`error`, the default, fails the run; `warn` is reported but does not) and `description` (shown under a failure). Unknown fields are errors, so typos are caught. Before running, RowGuard checks that every table and column a rule names exists.

| Type | Fails on | Fields |
| --- | --- | --- |
| `unique` | two or more rows with the same value (or combination) in `columns`; rows with an empty value there are skipped | `table`, `columns` |
| `not_empty` | rows where any of `columns` is NULL or blank text | `table`, `columns` |
| `ref_exists` | rows whose `column` has a value not found in `references.column` of `references.table` | `table`, `column`, `references: { table, column }` |
| `range` | rows where `column` is below `min` or above `max` (both inclusive, give one or both) | `table`, `column`, `min`, `max` |
| `custom_sql` | any row returned by your own query | `sql`: one `SELECT` (or `WITH ... SELECT`), no `;` |

Examples of each are in [demo/rules.yml](demo/rules.yml). The SQL behind every rule appears in the JSON report.

## Command line

```text
rowguard check <rules.yml> [--format text|json] [--max-rows N]
```

- `--format json` prints a machine-readable report: overall `ok`, counts, and for each rule its status, failing row count, sample rows, SQL and parameters.
- `--max-rows` sets the sample rows shown per failing rule (default 20). The count always covers every row.
- Exit codes: `0` all rules passed (warnings allowed), `1` a rule failed, `2` RowGuard could not run (bad arguments, invalid rules file, unknown table or column, unreachable source).

## GitHub Action

```yaml
- uses: actions/checkout@v7
- uses: ABHISEK45/RowGuard@main
  with:
    rules: rowguard.yml      # default
    max-rows: 20             # optional
```

The step fails when a rule fails, writes the report to the job summary, and sets the outputs `passed` (`true`/`false`) and `exit-code`. For a Grist source, pass the API key as a secret: `env: { GRIST_API_KEY: ${{ secrets.GRIST_API_KEY }} }`.

This repository runs its own action on the demo data in [.github/workflows/action-self-test.yml](.github/workflows/action-self-test.yml).

## Supported sources

**SQLite** file. Opened read-only.

```yaml
source:
  type: sqlite
  path: ./data.db
```

**Grist** document, through Grist's REST `/sql` endpoint, which accepts only a single `SELECT` and cannot change the document.

```yaml
source:
  type: grist
  server: https://docs.getgrist.com
  doc_id: your-doc-id
  api_key_env: GRIST_API_KEY   # name of the environment variable holding the key (default)
```

Grist's internal columns (`manualSort`, `gristHelper_*`) are hidden from reports. The Grist adapter is tested against recorded API responses, not yet against a live Grist server. Grist stores a blank cell as a default value rather than NULL. RowGuard handles this: a blank reference (`0` in a Ref column) counts as empty, so `ref_exists` and `unique` skip it and `not_empty` reports it, and blank text (`''`) is empty for every source. A blank number in Grist is stored as `0` and cannot be told apart from a real zero, so `not_empty` does not report it.

## Safety

RowGuard only reads. SQLite files are opened read-only and Grist's `/sql` endpoint refuses changes, so even a `custom_sql` rule cannot modify data. The check that `custom_sql` is a single `SELECT` is an early, friendly error, not the safety boundary.

## Development

```sh
npm ci
npm run check          # lint, type-check, tests
npm run build          # compile to build/
npm run build:action   # bundle the action into dist/ (commit the result)
npm run demo:db        # rebuild demo/shop.db from demo/shop.sql
```

Requires Node 24 or newer. TypeScript (strict), Vitest, ESLint. Progress and decisions: [PROGRESS.md](PROGRESS.md). How the code works, step by step: [docs/LEARNING.md](docs/LEARNING.md).

## License

[MIT](LICENSE) © Abhisek Thakur
