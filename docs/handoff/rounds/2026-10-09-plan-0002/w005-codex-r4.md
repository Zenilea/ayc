Implemented the shared path and process helpers, case insensitive deploy protection, scoped pruning, ignored secret retention, and race checked `.next` cleanup. Close now reports live worker groups and uses the guard’s exit status. Updated the orchestrator docs and tests.

**Changed files**

- [scripts/lib.sh](/Users/adhitya/Projects/ayc/scripts/lib.sh) — added shared canonical path, identity, containment, and in use helpers.
- [scripts/wt-prune.sh](/Users/adhitya/Projects/ayc/scripts/wt-prune.sh) — added path and branch scoping plus ignored secret retention.
- [scripts/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/footprint-guard.sh) — adopted shared helpers, guarded deletion, and formats its report from the existing measurement.
- [scripts/round.sh](/Users/adhitya/Projects/ayc/scripts/round.sh) — added deploy protections, worker group handling, and scoped close behavior.
- [scripts/test/wt-prune.sh](/Users/adhitya/Projects/ayc/scripts/test/wt-prune.sh) — added scope, in use, and secret cases.
- [scripts/test/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/test/footprint-guard.sh) — tightened exit and deploy candidate checks.
- [scripts/test/round.sh](/Users/adhitya/Projects/ayc/scripts/test/round.sh) — added deploy, symlink, signal, worker group, and scope coverage.
- [docs/operations.md](/Users/adhitya/Projects/ayc/docs/operations.md) — updated round workflow and close behavior.
- [docs/handoff/rounds/README.md](/Users/adhitya/Projects/ayc/docs/handoff/rounds/README.md) — updated orchestrator checklist.

**Verification**

- `/bin/bash -n` on all touched shell scripts: **exit 0**
- `/bin/bash scripts/test/wt-prune.sh`: `PASS --under and --branch-prefix leave matching worktrees and stale metadata outside scope untouched`
- `/bin/bash scripts/test/footprint-guard.sh`: `PASS deploy worktree-shaped candidate is scanned and explicitly kept`
- `/bin/bash scripts/test/round.sh`: `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`
- `/bin/bash scripts/test/footprint.sh`: `PASS text measurement leaves fixture file list unchanged`
- `bash scripts/footprint-guard.sh --dry-run`: `Result: ok`
- `bash scripts/round.sh --help`: **exit 0**
- `bash scripts/round.sh status 2026-10-09-nope`: **exit 0**, reports no round files, worktrees, or statuses.
- `grep -n 'rm -rf' scripts/round.sh scripts/footprint-guard.sh scripts/wt-prune.sh`: **exit 0**; round and guard deletions are inside the checked `.next` subshells. The prune script’s match only removes its temporary directory.
- `git diff --check`: **exit 0**

**Remaining risk:** `round.sh` protects its managed paths, but an arbitrary worker command run outside the documented Codex sandbox can still deliberately access deployment files. No blockers remain.