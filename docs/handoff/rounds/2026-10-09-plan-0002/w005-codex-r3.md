**Implemented all requested round safety fixes and expanded the fixture tests.** No blockers remain.

Changed files:

- [scripts/round.sh](/Users/adhitya/Projects/ayc/scripts/round.sh) — process-group signal handling, stdin isolation, safe path checks, round-scoped worktrees, and malformed close-marker refusal.
- [scripts/test/round.sh](/Users/adhitya/Projects/ayc/scripts/test/round.sh) — symlink, signal, loader execution, prefix-collision, and noninteractive-read coverage.
- [docs/operations.md](/Users/adhitya/Projects/ayc/docs/operations.md) and [docs/handoff/rounds/README.md](/Users/adhitya/Projects/ayc/docs/handoff/rounds/README.md) — round instructions and checklist.
- [.gitignore](/Users/adhitya/Projects/ayc/.gitignore) and [scripts/test/run.sh](/Users/adhitya/Projects/ayc/scripts/test/run.sh) — `.runs/` ignore rule and round-test registration.

Verification results:

- `bash -n scripts/round.sh scripts/test/round.sh scripts/test/run.sh` — exit 0.
- `/bin/bash scripts/test/round.sh` — `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`; exit 0. Its TERM test also confirmed no job-control termination noise.
- `/bin/bash scripts/test/footprint-guard.sh` — `PASS deploy output is excluded from candidate actions`; exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — `PASS main worktree and main branch remain untouched`; exit 0.
- `bash scripts/round.sh --help` — begins `Usage:`.
- `bash scripts/round.sh status 2026-10-09-nope` — `round.json: absent`; exit 0.
- Safety grep — only one `rm -rf`, targeting `"$expected/apps/web/.next"`; no `--force`.
- `git diff --check` — exit 0.
- The fixture’s `sh -c 'read x'` worker exited promptly with stdin detached.

Residual risk: `close` invokes global `wt-prune`, which can remove other clean worktrees already merged into its base. The round script does not write to deploy, but a supplied worker command could explicitly access it if run without workspace restrictions.