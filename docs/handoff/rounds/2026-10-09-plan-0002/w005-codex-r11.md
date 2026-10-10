Implemented the protections and regressions. `wt-prune.sh` now detects nested repositories, protects branches, refuses grafts and replace refs, and keeps worktrees without a valid commit at `HEAD`. Explicit base names are checked for branch/tag ambiguity.

Changed files:

- `scripts/lib.sh`
- `scripts/wt-prune.sh`
- `scripts/round.sh`
- `scripts/test/wt-prune.sh`
- `scripts/test/round.sh`
- `docs/operations.md`
- `docs/handoff/rounds/README.md`

Verification:

- `/bin/bash -n` on touched scripts — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; `PASS tracked nested repositories are retained and the find mutant is detected`; missing-object case passed.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; `PASS deploy worktree-shaped candidate is scanned and explicitly kept`.
- `/bin/bash scripts/test/round.sh` — exit 0; `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`.
- `bash scripts/wt-prune.sh --dry-run` — exit 0; `Summary: would remove 0, kept 0, stale 0`.
- `git diff --check` — exit 0.

The small race window between final recheck and `git worktree remove` remains and is documented.