# W-006 harsh Opus review, round 9 (2026-10-10 07:05 EDT, HEAD 80741731)

Scores /10: safety 6, correctness 7, robustness 7, test coverage 7, readability 8, error handling 7, docs 7, performance 9, overall 6.

Round-8 status: N1, N2, N4, N5, N6, N7 fixed; N3 partial (finding 4). Surviving mutants: pre-delete nested recheck, round.sh refuse_replace_refs.

1. HIGH wt-prune.sh:312,243: finds run on the recorded path; when it is a symlink BSD find does not follow it, nothing is found, and `git worktree remove` deleted the target including a nested repo (reproduced).
2. MEDIUM wt-prune.sh:174,180,522: protected/in-use branch compares are case-sensitive but loose refs share one file on APFS; worktrees on `Main` and `Feature` were removed and refs/heads/main and feature deleted (reproduced).
3. MEDIUM wt-prune.sh:312,243: an unreadable directory makes find fail and the whole run die (reproduced); refuses open, close dies without close.json.
4. LOW lib.sh:8-11: GIT_NO_REPLACE_OBJECTS exported before the unset loop, so it is unset again (verified).
5. LOW tests: pre-delete nested recheck and round.sh replace-ref refusal untested.
6. LOW lib.sh:17-23: ambiguity checked only heads vs tags; refs/heads/origin/main vs refs/remotes/origin/main resolves silently to the branch (reproduced).
7. LOW wt-prune.sh:435: dead `'nested repository: '*` case.
8. LOW docs: contradicted by 1 and 2; ambiguous-base refusal and unreadable-directory behaviour missing.
