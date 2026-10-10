# W-003 Opus review, round 2 (2026-10-10 00:35 EDT)

No blockers. Scores /10: safety 8, correctness 8, test coverage 7, readability 6, docs 6. Verdict: safe in report-only form; fix items 1-5 before delete mode.

Round-1 status: 1 fixed (identity match, case-folded lsof), 2 fixed, 3 fixed, 4 fixed, 5 mostly (path race remains), 6 partially (one grep still cannot fail), 7 not fixed, 8 fixed, 9 mostly, 10 fixed, 11 fixed, 12 optional.

1. should-fix: the guard runs footprint.sh and wt-prune.sh from $MAIN_DIR (the dev checkout) even when launched from ayc-deploy, so the daily agent's behaviour depends on the dev branch. Run helpers from $SCRIPT_DIR and give wt-prune.sh an AYC_MAIN_DIR root override.
2. should-fix: test line 225 greps 'would delete', which is never printed.
3. should-fix: test line 254 accepts exit 0 where 3 is required.
4. should-fix: after the fresh lsof, the path is not re-checked before rm; re-run the resolve, expected-path and deploy identity checks right after capture_lsof.
5. should-fix: no test for a case-variant deploy path in delete mode, nor for the deploy copy with AYC_MAIN_DIR unset.
6. nit: a symlinked AYC_WT_DIR silently keeps everything; warn once.
7. nit: on exit 3 with a WARN present, the notification shows the WARN line; put the leftover line first.
8. nit: AYC_MAIN_DIR pointing at a linked worktree passes; require --git-common-dir to equal $MAIN_DIR/.git.
9. nit: footprint.sh does not validate AYC_MAIN_DIR on its own.
10. nit: docs/operations.md lacks manual guard usage, exit codes, budget variables, AYC_MAIN_DIR.
