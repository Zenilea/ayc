Tenth harsh review at fa66774c: safety 9; one MEDIUM plus four LOW. Fix all five; scripts/wt-prune.sh, tests, docs. Report under 200 words with each verification result line.

1. MEDIUM allowlist for workspace packages (supervisor decision): a path is build output when (a) its first segment or basename is exactly one of node_modules, .next, .turbo, dist, coverage, playwright-report, test-results, or the basename ends .tsbuildinfo or equals .DS_Store; OR (b) its first segment is `apps` or `packages` and its THIRD segment (index 2) is exactly one of those build names. `imports/dist/report.csv` stays non-build; `apps/web/node_modules/.bin/next`, `packages/db/dist/index.js`, `apps/web/.next/cache/x` are build output; `apps/web/src/dist.txt` and `packages/db/imports/dist/x` are NOT. Tests for each of those paths. Make the round.sh code-worker pnpm shim create apps/web/node_modules/.bin/x and packages/db/dist/x and assert the code worktree is pruned at close.
2. LOW test/round.sh replace-ref test: plant a `.next` in the round worktree and assert it survives the refused close and that the output does not contain `wt-prune failed during close` (so round.sh refuses before clean_round_next, not wt-prune).
3. LOW wt-prune.sh is_protected_ref_casefold: write for-each-ref output to a temp file first; non-zero exit means protected (return 0).
4. LOW test/wt-prune.sh cleanup: `chmod -R u+rwx "$TEST_ROOT" 2>/dev/null` before rm -rf in the cleanup trap.
5. LOW declare other_folded local in branch_protected_for_entry.
Docs: state rule (b) exactly in docs/operations.md and docs/handoff/rounds/README.md.

Verify: /bin/bash -n on touched scripts; /bin/bash scripts/test/wt-prune.sh; /bin/bash scripts/test/round.sh (foreground); /bin/bash scripts/test/footprint-guard.sh; bash scripts/wt-prune.sh --dry-run.
