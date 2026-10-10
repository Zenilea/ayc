Implemented the merge-aware prune rule, Git environment clearing, submodule and index-flag protection, and the exact ignored-build allowlist.

- `/bin/bash -n` on all touched scripts — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — `PASS worktree with a gitlink submodule is always retained`; the old-cherry mutant was caught.
- `/bin/bash scripts/test/footprint-guard.sh` — `PASS deploy worktree-shaped candidate is scanned and explicitly kept`.
- `/bin/bash scripts/test/round.sh` — `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`.
- `git diff --check` — exit 0.

The native `--relative-paths` test ran and passed. The scoped diff contains the eight intended files; pre-existing untracked files were left untouched.