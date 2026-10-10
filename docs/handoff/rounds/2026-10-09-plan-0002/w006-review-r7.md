# W-006 harsh Opus review, round 7 (2026-10-10 05:45 EDT, HEAD 65d5ab8f)

Scores /10: safety 6, correctness 6, robustness 7, test coverage 6, readability 8, error handling 8, docs 7, performance 7, overall 6.

Round-6 status: 1 to 8 fixed; eleven mutants trip. Cherry-pick "removed" test vacuous (same SHA, ancestry path).

1. HIGH wt-prune.sh:266-281: $BASE resolved inside each worktree, so `--base HEAD` / `@` means the worktree's own HEAD and an unmerged worktree is removed (reproduced); round.sh close --base HEAD follows the same path.
2. MEDIUM wt-prune.sh:216-230: an ignored nested repository collapses to one record (`!! imports/dist/`) that matches the allowlist by basename; its contents are never walked and were deleted (reproduced).
3. MEDIUM wt-prune.sh:271-284: patch-id strips hunk positions; same insertion elsewhere counts as merged and the branch was deleted (reproduced).
4. MEDIUM test/wt-prune.sh:53-59: cherry-pick test yields the identical SHA, so it exercises ancestry, not patch-id; a `return 1` mutant survives.
5. LOW wt-prune.sh:270: orphan/unrelated history makes merge-base fail and the run die.
6. LOW performance: 3 processes per base commit; 906 commits 7.0 s.
7. LOW wt-prune.sh:275,281: `git show` honours colour/textconv config; with color.ui=always the rule never matches.
8. LOW tests: $git_dir/modules branch and clear_git_env in round.sh/footprint-guard.sh untested.
9. LOW docs: merged rule undocumented; "every other ignored path keeps the worktree" false while 2 stands.

Supervisor decision (2026-10-10): drop the patch-id rule; merged = ancestry only. Resolves 3, 4, 6, 7.
