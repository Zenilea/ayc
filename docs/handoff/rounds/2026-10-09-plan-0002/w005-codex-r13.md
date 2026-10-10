Implemented the workspace build-output rule, fail-closed ref enumeration, fixture cleanup permissions, and stronger replace-ref close assertions. Updated both docs.

- `/bin/bash -n scripts/wt-prune.sh scripts/test/wt-prune.sh scripts/test/round.sh` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; `PASS workspace package build outputs are allowlisted only at the third segment`.
- `/bin/bash scripts/test/round.sh` — exit 0; `PASS close removes merged and SIGKILL leftovers while keeping rebased, cherry-picked, unmerged, and symlinked worktrees`.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; `PASS deploy worktree-shaped candidate is scanned and explicitly kept`.
- `bash scripts/wt-prune.sh --dry-run` — `Summary: would remove 0, kept 0, stale 0`.
- `git diff --check` — exit 0.