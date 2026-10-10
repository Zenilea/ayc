Implemented all eight findings.

Changed files:

- `scripts/wt-prune.sh` — added deploy protection, pre-delete race checks, CAS branch deletion, and scoped stale-registration removal.
- `scripts/round.sh` — separated guard JSON from stderr warnings.
- `scripts/footprint-guard.sh` — avoids exporting a nonexistent default deploy path.
- `scripts/test/wt-prune.sh` — added race, deploy, stale-lock, and case mutant checks.
- `scripts/test/round.sh` — added deterministic case-mutant and failing-lsof coverage.
- `scripts/test/footprint-guard.sh` — probes the deploy root without relying on its `.next`.
- `docs/operations.md`, `docs/handoff/rounds/README.md` — documented stale registrations and deploy refusal.

Verification results:

- `/bin/bash -n` on touched scripts — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — `PASS scoped prune removes only the in-scope stale admin record` (exit 0).
- `/bin/bash scripts/test/footprint-guard.sh` — `PASS deploy worktree-shaped candidate is scanned and explicitly kept` (exit 0).
- `/bin/bash scripts/test/round.sh` — `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree` (exit 0).
- `/bin/bash scripts/test/footprint.sh` — `PASS text measurement leaves fixture file list unchanged` (exit 0).
- `bash scripts/footprint-guard.sh --dry-run` — `Result: ok` (exit 0).
- `git diff --check` — exit 0.

The race, deploy-protection, recorded-path, and both round case-variant mutants were caught by their assertions. Scoped stale cleanup removes only the matching admin registration and leaves its branch and other registrations intact.