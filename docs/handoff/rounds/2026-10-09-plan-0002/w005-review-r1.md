# W-005 Opus review, round 1 (2026-10-10 01:10 EDT)

Scores /10: safety 5, correctness 6, test coverage 5, readability 8, docs 6. Verdict: fix 1-3 before the W-006 trial.

1. BLOCKER: finalize_worker and close follow symlinks before rm (a worker that replaces apps/web with a symlink into the deploy dir gets deploy's .next deleted; close resolves a swapped worktree with cd -P). Require non-symlink $WORKTREE, apps, apps/web and an exact resolved path.
2. BLOCKER: round worktrees are picked by path prefix `<round>-`, so round 2026-10-10-r1 claims 2026-10-10-r1-x-foo. Match the porcelain branch line `refs/heads/<round>/` instead.
3. should-fix: INT/TERM leave the worker command running (kill reaches only the subshell); use a process group and wait before finalize.
4. should-fix: ROOT is wherever the script lives while the guard defaults to ~/Projects/ayc; export AYC_MAIN_DIR=$ROOT to children and refuse when the git common dir is not $ROOT/.git.
5. should-fix: worker only checks round.json exists; a closed round can start workers without the guard. Refuse when close.json is newer.
6. should-fix: AYC_CONTENT_CHECK uses embedded single quotes; build with printf %q and document `sh -c "$AYC_CONTENT_CHECK"`.
7. should-fix: tests miss INT/TERM, a fully merged close exiting 0, a real rebase/cherry-pick case, close skipping an in-use worktree, the loader form, status, symlinks, prefix collision.
8. should-fix: docs: merging "from the integration worktree" is impossible while main is checked out in the main checkout; say how integration works; say wt-prune also removes other clean merged worktrees; explain open's exit codes, close --base, round.json/close.json.
9. nit: WORKER_FINALIZED set late; a second signal re-runs cleanup.
10. nit: close on a never-opened round creates .runs/<round>; AYC_WT_DIR=/ gives a // prefix.

Holds: pnpm only for --code inside the worktree; `..` rejected; spaces quoted; no --force; open creates nothing when refused; test cleanup kills its processes; bash 3.2 clean.
