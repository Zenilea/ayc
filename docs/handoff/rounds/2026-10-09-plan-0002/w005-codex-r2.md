Implemented the review fixes in `round.sh`, its fixture tests, and the requested docs. The expanded round fixture passes all 19 assertions, including symlink protection, branch-based scope, INT/TERM cleanup, and in-use worktrees.

Changed files:

- [scripts/round.sh](/Users/adhitya/Projects/ayc/scripts/round.sh)
- [scripts/test/round.sh](/Users/adhitya/Projects/ayc/scripts/test/round.sh)
- [docs/operations.md](/Users/adhitya/Projects/ayc/docs/operations.md)
- [docs/handoff/rounds/README.md](/Users/adhitya/Projects/ayc/docs/handoff/rounds/README.md)

Verification results:

- `bash -n scripts/round.sh scripts/test/round.sh scripts/test/run.sh` — exit 0.
- `/bin/bash scripts/test/round.sh` — exit 0; all 19 lines printed `PASS`.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; final line: `PASS deploy output is excluded from candidate actions`.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; final line: `PASS main worktree and main branch remain untouched`.
- `bash scripts/round.sh --help` — exit 0; first line: `Usage:`.
- `grep -n 'rm -rf\|--force\|cd -P' scripts/round.sh` — exit 0; no `--force`; the only removal is `rm -rf "$expected/apps/web/.next"` after path checks.
- `git diff --check` — exit 0.

Remaining risks: `wt-prune` still prunes any clean worktree whose commits are in the selected base, as documented. Worker commands can access paths outside their worktree if run without the intended sandbox. The unrelated untracked workspace content remains untouched.