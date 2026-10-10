# W-006 harsh Opus review, round 2 (2026-10-10 02:55 EDT)

Scores /10: safety 8, correctness 8, robustness 8, test coverage 7, readability 8, error handling 8, docs 7, performance 7, overall 7.5. No blockers. Round-1 items: 1,2,4-11 fixed; 3 partially (ignored user data still removed; README stale).

Hard questions: (1) wt-prune still deletes ignored files other than build output, and `.env` files inside ignored directories are invisible to `git status --ignored`; (2) no path into deploy with a normal environment; the only way in is an overridden HOME.

1. MEDIUM wt-prune.sh:150: keep the worktree for any ignored path outside a build allowlist; find `.env*` with find, pruning node_modules.
2. MEDIUM round.sh:75, guard:81: deploy default keyed to $HOME only; also protect the owner home's Projects/ayc-deploy via dscl.
3. MEDIUM tests: case-variant in-use tests cannot fail (mutants pass); register the worktree and cd the sleep through an uppercase path.
4. MEDIUM test/round.sh: default deploy protection untested.
5. MEDIUM README last bullet is now false (close prunes only this round's worktrees); say other ignored files are deleted.
6. LOW lib.sh cwd_in_use: one /bin/pwd fork per lsof line (about 1 s per call); canonicalize only candidate lines.
7. LOW pgid files never cleared; ignore the pgid when .status exists.
8. LOW close discards wt-prune output if it dies.
9. LOW wt-prune prints "prune" lines with --branch-prefix but does not prune.
10. LOW "reason unavailable" for a round worktree outside AYC_WT_DIR.
11. LOW path_is_inside_identity should canonicalize inside the helper.
12. LOW no test for kept worktrees plus a guard block (expect 4).
Readability: the close branch is about 130 lines with inline Python; split into named functions.
