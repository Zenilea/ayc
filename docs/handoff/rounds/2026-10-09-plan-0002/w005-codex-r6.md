Implemented the review fixes across the shared helpers, pruning rules, round handling, tests, and docs.

Changed files:

- `scripts/lib.sh` — deploy-root discovery and safe identity walks.
- `scripts/wt-prune.sh` — ignored-path allowlist, scoped stale pruning, and removal rechecks.
- `scripts/round.sh` — case-safe in-use checks and captured guard failure output.
- `scripts/test/wt-prune.sh` — case-variant mutants, log evidence, and scoped stale tests.
- `scripts/test/footprint-guard.sh` — real-owner deploy protection test.
- `scripts/test/round.sh` — default deploy mutant, case-variant close, and failure-output tests.
- `docs/operations.md` — exact pruning rules and workflow.
- `docs/handoff/rounds/README.md` — updated orchestrator checklist.

Verification results:

- `/bin/bash -n …` — `exit=0; output=(empty)`
- `/bin/bash scripts/test/wt-prune.sh` — `PASS scoped prune runs git worktree prune for in-scope missing directories` (exit 0)
- `/bin/bash scripts/test/footprint-guard.sh` — `PASS deploy worktree-shaped candidate is scanned and explicitly kept` (exit 0)
- `/bin/bash scripts/test/round.sh` — `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree` (exit 0)
- `/bin/bash scripts/test/footprint.sh` — `PASS text measurement leaves fixture file list unchanged` (exit 0)
- `bash scripts/footprint-guard.sh --dry-run` — `Result: ok` (exit 0)
- `git diff --check` — exit 0.

The raw-path and exact-case mutants tripped their case-variant assertions; the HOME-root mutant tripped the default deploy protection assertion.

Remaining risk: scoped stale cleanup invokes Git’s metadata prune, which may forget registrations for other worktrees whose directories are already missing; it does not remove existing worktree directories.