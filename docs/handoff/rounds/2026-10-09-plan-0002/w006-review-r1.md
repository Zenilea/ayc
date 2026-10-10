# W-006 harsh Opus review, round 1 (2026-10-10 02:05 EDT)

Scores /10: safety 5, correctness 7, robustness 6, test coverage 6, readability 7, error handling 8, docs/operability 6, performance 8, overall 6. Verdict: not accepted.

Hard questions: (1) yes, close's wt-prune removes any clean merged worktree of the repo anywhere, including its ignored files (a .env.local was deleted in a fixture); (2) yes, round.sh's deploy check compares Python realpath output case-sensitively and only checks AYC_DEPLOY_DIR when set, so a case-variant AYC_WT_DIR created and deleted a worktree inside the fake deploy dir.

1. BLOCKER round.sh:49-61: case-variant AYC_WT_DIR or AYC_DEPLOY_DIR override lets round.sh write and delete inside deploy; default ~/Projects/ayc-deploy unprotected. Reuse the guard's identity checks; always include the default.
2. BLOCKER round.sh:302, wt-prune.sh:91,117,121: in-use check compares case-preserved paths with lsof's on-disk case; an in-use worktree and its .next were deleted. Canonicalize with /bin/pwd -P or compare inodes.
3. BLOCKER round.sh:316: close prunes worktrees outside the round and deletes their ignored files. Filter wt-prune by round; keep worktrees holding secrets.
4. should-fix: check-then-delete race on swapped parent symlinks; use (cd -P && verify && rm -rf ./.next).
5. should-fix: close ignores the guard's exit status, so an over-budget close returns 0.
6. should-fix: a SIGKILLed round.sh leaves the worker running unseen; record the pgid and report live groups.
7. should-fix: checklist omits `round.sh open`; the Codex example lacks --add-dir and -o.
8. should-fix: footprint paragraph in operations.md splits a sentence from its code block.
9. should-fix: test/footprint-guard.sh:269 still accepts exit 0; 351-357 cannot fail.
10. should-fix: trial-log.md: open report empty, first SIGKILL tested nothing, pgrep matched round.sh, exit codes blank; rerun the SIGKILL step and record exit codes.
11. nits: unreachable line 151; TERM after a normal finish not waited; HUP untested; reused worker name overwrites .status; .next symlinks deleted here but kept by the guard.
