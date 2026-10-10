# W-005 Opus review, round 2 (2026-10-10 01:30 EDT)

Scores /10: safety 8, correctness 7, test coverage 7, readability 7, docs 8. Verdict: W-006 may run in delete mode after the `< /dev/null` fix; no remaining way for rm to reach outside this round's worktrees.

Round-1 status: 1-6, 8, 10 fixed; 7 mostly (gaps below); 9 fixed with a small window.

1. should-fix: under set -m the background worker keeps the caller's stdin; a tty read stops it with SIGTTIN and wait never returns. Add `< /dev/null` to both launches.
2. should-fix: HUP not trapped; worker outlives a terminal hangup and finalize never runs. Trap HUP as 129.
3. should-fix: a worker that ignores TERM blocks wait forever; after about 10 s send KILL to the group.
4. should-fix: the collision test has no .next in the other round's worktree, so the dangerous case is not tested.
5. should-fix: no test with $WORKTREE or apps as a symlink; INT/TERM tests do not check .next removal; AYC_CONTENT_CHECK never run through sh -c.
6. nit: job control prints "Terminated: 15" noise.
7. nit: window between `trap - INT TERM` and the trap '' in finalize.
8. nit: malformed close.json counts as not newer.
9. nit: a failing `git worktree list` in process substitution is not caught.
10. nit: a path mismatch is reported as "symlinked path".
11. nit: descendants in the worker group keep running on normal exit while .next is deleted.
