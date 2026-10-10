Implemented the symlink-path checks, fail-closed filesystem scans, case-insensitive branch protection, expanded base ambiguity detection, and `clear_git_env` ordering. Added regression and mutant checks; updated both docs. Only the requested tracked files changed; the unrelated untracked files remain untouched.

- `/bin/bash -n scripts/lib.sh scripts/wt-prune.sh scripts/round.sh scripts/test/wt-prune.sh scripts/test/round.sh` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; `PASS case-insensitive protected branch assertion fails under the case-fold mutant`.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; `PASS deploy worktree-shaped candidate is scanned and explicitly kept`.
- `/bin/bash scripts/test/round.sh` — exit 0; `PASS round close refuses replace refs before pruning`.
- `bash scripts/wt-prune.sh --dry-run` — `Summary: would remove 0, kept 0, stale 0`.
- `git diff --check` — exit 0.

The symlink mutant check also passed and restored its fixture. The documented small window between the final recheck and `git worktree remove` remains. No blockers.