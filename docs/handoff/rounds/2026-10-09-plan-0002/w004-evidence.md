# W-004 evidence: content:check --root (2026-10-10 00:50 EDT)

Supervisor checks in the main checkout: vitest content-root.test.ts 4 passed; pnpm typecheck exit 0; eslint on the three TS files exit 0; Prettier clean after one formatting fix (round 2); bash scripts/test/content-check-root.sh 3 PASS; bash scripts/test/run.sh 65 PASS, exit 0. Default run unchanged: `4 courses, 31 units, 249 topics, 2872 questions`, exit 0.

Sandbox check (ADR-0004 confirmation): worktree ~/Projects/ayc-wt/2026-10-10-w004probe with no node_modules and a deliberate YAML defect appended to packages/content/courses/physics-1/units/1/topics/1.1.yaml.

- Attempt 1, the tsx CLI (`packages/content/node_modules/.bin/tsx ... --root <wt>`) from inside `codex exec -C <wt> -s workspace-write`: fails before checking anything with `listen EPERM` on `$TMPDIR/tsx-501/<pid>.pipe`; the tsx CLI opens an IPC unix socket that the sandbox forbids. See w004-sandbox-codex.md.
- Attempt 2, the loader form `node --import /Users/<owner>/Projects/ayc/packages/content/node_modules/tsx/dist/esm/index.mjs /Users/<owner>/Projects/ayc/packages/content/bin/content-check.ts --root <wt>/packages/content` from the same sandbox: exit 1 with `physics-1 (packages/content/courses/physics-1): YAMLParseError ...` and `3 courses, 23 units, 206 topics, 2378 questions`; the same command with `--root /Users/<owner>/Projects/ayc/packages/content` printed `4 courses, 31 units, 249 topics, 2872 questions`, exit 0. See w004-sandbox-codex-r2.md.

Consequence for ADR-0004: content workers must use the `node --import` loader form, never the tsx CLI. round.sh (W-005) exports it as AYC_CONTENT_CHECK and docs/operations.md will say so.

Codex thread for W-004: see w004-codex.log (session id line).
