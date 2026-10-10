Implemented the review items: shared deploy-root and path identity helpers, case insensitive cwd checks, ignored-file classification, scoped pruning, worker PGID cleanup, and named close helpers. Updated the docs and added the requested fixture cases, including a check that fails when canonicalization is deliberately broken.

**Verification**

- `/bin/bash -n` on all touched shell scripts: **exit 0**
- `/bin/bash scripts/test/wt-prune.sh`: `PASS --under and --branch-prefix leave matching worktrees and stale metadata outside scope untouched`
- `/bin/bash scripts/test/footprint-guard.sh`: `PASS owner-home deploy is protected when HOME points elsewhere and no override is set`
- `/bin/bash scripts/test/round.sh`: `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`
- `/bin/bash scripts/test/footprint.sh`: `PASS text measurement leaves fixture file list unchanged`
- `bash scripts/footprint-guard.sh --dry-run`: `Result: ok`
- Timed `cwd_in_use` with 400 captured cwd entries: `real 0.02` seconds
- `git diff --check`: **exit 0**

No blockers remain. `round.sh` protects managed worktree and cleanup paths; an arbitrary worker command can still deliberately access deploy files if run outside its documented sandbox.