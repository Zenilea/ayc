# W-006 harsh Opus review, round 5 (2026-10-10 04:30 EDT, HEAD 1b6f7239)

Scores /10: safety 5, correctness 7, robustness 6, test coverage 7, readability 8, error handling 7, docs 8, performance 8, overall 6.

Round-4 status: 1 to 8 fixed; mutants for the CAS delete and scoped prune both trip their tests.

1. HIGH wt-prune.sh:195,343,393: `git status` honours `status.showUntrackedFiles no`; with it set a worktree holding untracked notes.txt and an ignored secret.db was reported "0 ignored paths" and deleted (reproduced).
2. MEDIUM wt-prune.sh:343,393: skip-worktree / assume-unchanged edits are invisible to status and are lost (reproduced).
3. MEDIUM wt-prune.sh:180-181: gitdir compare is a plain string; relative gitdir files (`--relative-paths`, `worktree.useRelativePaths`) break the scoped stale prune, close exits 1 with no close.json (reproduced).
4. LOW wt-prune.sh:131-136,404-407: main worktree's branch excluded from the in-use check; update-ref -d deletes a branch checked out in main (reproduced).
5. LOW wt-prune.sh:392-407: CAS failure after remove dies with a misleading message and loses the summary.
6. LOW wt-prune.sh:275-282: identical if/else arms; "prune" line printed before the removal can fail.
