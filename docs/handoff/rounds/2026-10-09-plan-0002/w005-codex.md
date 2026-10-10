Implemented W-005. `round.sh` now opens rounds, creates and runs content or code workers, cleans worker `.next` output on exit, and closes rounds through `wt-prune`. Added the fixture tests and orchestrator documentation.

Changed files:

- [scripts/round.sh](/Users/adhitya/Projects/ayc/scripts/round.sh)
- [scripts/test/round.sh](/Users/adhitya/Projects/ayc/scripts/test/round.sh)
- [scripts/test/run.sh](/Users/adhitya/Projects/ayc/scripts/test/run.sh)
- [.gitignore](/Users/adhitya/Projects/ayc/.gitignore)
- [docs/operations.md](/Users/adhitya/Projects/ayc/docs/operations.md)
- [docs/handoff/rounds/README.md](/Users/adhitya/Projects/ayc/docs/handoff/rounds/README.md)

Verification:

- `bash -n scripts/round.sh scripts/test/round.sh scripts/test/run.sh` — exit 0.
- `bash scripts/test/round.sh` — exit 0; all ten assertions printed `PASS`.
- `bash scripts/test/footprint-guard.sh` — exit 0; final line: `PASS deploy output is excluded from candidate actions`.
- `bash scripts/test/wt-prune.sh` — exit 0; final line: `PASS main worktree and main branch remain untouched`.
- `bash scripts/round.sh --help` — exit 0; printed the documented usage and exit codes.
- `bash scripts/round.sh status 2026-10-09-nope` — exit 0; printed `round.json: absent`, `close.json: absent`, `worktrees: none`, and `worker statuses: none`.
- `grep -n 'rm -rf\|--force' scripts/round.sh` — found only the two `.next` cleanup lines; no `--force`.
- `git diff --check` — exit 0.

Risks: `close` invokes the existing global `wt-prune`, which may remove other clean, merged worktrees for the selected base. A caller-supplied worker command could access paths beyond its worktree if run without the intended sandbox. The script’s own cleanup is confined to round worktrees, and the fixture confirmed the deploy output remains intact. The full test runner was not run, as requested.

I left the unrelated untracked `.claude/`, handoff prompt, and `2026-10-10-trial/` content untouched. No blockers.