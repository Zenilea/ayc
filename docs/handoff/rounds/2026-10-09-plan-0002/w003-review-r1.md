# W-003 Opus review, round 1 (2026-10-10 00:10 EDT)

Reviewer: Opus `reviewer` agent, read-only, over scripts/footprint-guard.sh, its test, footprint.sh, wt-prune.sh, the launchd template and the install.sh diff.

Scores /10: safety 4, correctness 6, test coverage 5, readability 7, docs 7. Verdict: not ready; fix blockers 1 and 2 plus finding 3 and add the missing tests before the guard runs in delete mode.

1. BLOCKER: deploy and in-use checks compare paths case-sensitively; APFS is case-insensitive and `pwd -P` keeps typed case, so `bash ~/projects/ayc-deploy/scripts/footprint-guard.sh` would delete production's .next. Fix by identity (dev:inode) and case-folded lsof comparison.
2. BLOCKER: LaunchAgents are installed from ~/Projects/ayc-deploy, so the daily guard would take ROOT = deploy, see no worktrees, and count deploy twice. Fix with AYC_MAIN_DIR defaulting to ~/Projects/ayc.
3. should-fix: a missing AYC_DEPLOY_DIR silently disables the exclusion; always protect ~/Projects/ayc-deploy and die on a missing explicit override.
4. should-fix: symlinked $WT_DIR/x, apps or apps/web lets a .next elsewhere be deleted; require real_path == checkout_real/apps/web/.next.
5. should-fix: lsof sampled once before the measurement walks (TOCTOU); re-check before each rm.
6. should-fix: test's 'would delete' grep can never fail.
7. should-fix: test accepts exit 0 or 3 where 3 is required.
8. should-fix: tests depend on the host's real free space; set AYC_BUDGET_FREE_GB=0 except in the free-space case.
9. should-fix: missing cases (run from deploy root, symlink into deploy, case variants, missing AYC_DEPLOY_DIR, symlinked .next and apps/web, current-directory keep, flag conflict, unknown option, --notify).
10. nit: NaN budget never blocks.
11. nit: pass the osascript message as argv; say that a shown-size warning alone does not notify.
12. nit: wt-prune.sh lacks the guard's leading-slash fix (not required).

Clean: --dry-run/--report-only cannot reach rm; empty AYC_WT_DIR falls back; lsof failure fails safe; bash 3.2 constructs verified; EXIT trap preserves exit codes; budget maths in decimal GB.

Sent to Codex as w003-followup.md on thread 01a123ef-e904-7720-8118-ed06672b4400.
