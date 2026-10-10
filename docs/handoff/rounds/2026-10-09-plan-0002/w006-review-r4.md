# W-006 harsh Opus review, round 4 (2026-10-10 03:50 EDT, HEAD 954b05b4)

Scores /10: safety 6, correctness 7, robustness 6, test coverage 6, readability 8, error handling 6, docs 7, performance 8, overall 6.5.

Round-3 status: fixed 1, 3, 5, 6, 7, 9, 10, 11; partial 2 (one wt-prune assertion cannot fail; round.sh got only mutant a), 4 (prune is repo-wide), 8 (status/cherry not rechecked).

1. MEDIUM wt-prune.sh:275,300,306: cherry result stale at remove and forced `branch -D`; a commit made from outside the worktree after the check is lost (reproduced).
2. MEDIUM round.sh:277: guard stderr goes into the JSON file that write_close_json parses; any guard warning makes close exit 1 after pruning, with no close.json (reproduced).
3. MEDIUM wt-prune.sh:318-319: one missing round directory triggers repo-wide `git worktree prune`, dropping registrations of unrelated worktrees on unmounted volumes (reproduced); test never rechecks the out-of-scope stale record.
4. MEDIUM wt-prune.sh:7: no deploy check; run from ayc-deploy's own copy it removed a deploy worktree (reproduced in a fixture).
5. LOW wt-prune.sh:201-211: locked worktree with missing directory reported as prune but git skips locked records; close returns 4 forever.
6. LOW test/wt-prune.sh:170: asserts uppercase $IN_USE but git recorded lowercase; cannot fail.
7. LOW test/footprint-guard.sh:136-146: real-owner test depends on production apps/web/.next existing.
8. LOW docs: close pruning of missing-directory records, branch kept, undocumented.
