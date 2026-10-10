Implemented the ancestor-only merge rule, resolving the base in the main checkout. Added nested-repository detection and regressions for base refs, cherry-picks, orphan histories, inherited Git environment, and `$git_dir/modules`. Updated the operator docs.

Changed files:

- `scripts/wt-prune.sh`
- `scripts/round.sh`
- `scripts/test/wt-prune.sh`
- `scripts/test/round.sh`
- `scripts/test/footprint-guard.sh`
- `docs/operations.md`
- `docs/handoff/rounds/README.md`

Verification:

- `/bin/bash -n` on touched scripts — exit 0.
- `git diff --check` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; ancestor-only, `--base HEAD` mutant, orphan, nested-repository, and modules-mutant assertions passed.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; inherited Git environment assertion passed.
- `/bin/bash scripts/test/round.sh` — exit 0; inherited Git environment and round lifecycle assertions passed.
- `time bash scripts/wt-prune.sh --dry-run` — exit 0; `Summary: would remove 0, kept 0, stale 0`; elapsed `0.096 total`.

No unresolved blockers. The existing untracked handoff files and `.claude/` were preserved.