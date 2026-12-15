# Progress

Design doc: approved 15 Dec 2026 (kept outside the repo; the key decisions are copied below).

## Steps

| # | Step | Status |
| --- | --- | --- |
| 1 | Scaffold: TypeScript strict, ESLint, Vitest, CI, MIT license | Done |
| 2 | SQLite adapter | Next |
| 3 | Rules: schema, parser, SQL builder | Not started |
| 4 | Runner and reporter | Not started |
| 5 | CLI | Not started |
| 6 | Grist adapter | Not started |
| 7 | GitHub Action | Not started |
| 8 | README with demo | Not started |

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

## How to resume

```
npm ci
npm run check   # lint + typecheck + tests
```

Commits go straight to `main` as Abhisek Thakur, with plain messages.
