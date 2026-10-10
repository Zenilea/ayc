# W-006 harsh Opus review, round 6 (2026-10-10 05:05 EDT, HEAD 9b14fe33)

Scores /10: safety 6, correctness 7, robustness 7, test coverage 7, readability 8, error handling 8, docs 8, performance 8, overall 6.

Round-5 status: all six fixed; mutants for items 2, 3, 4 trip their tests. Native --relative-paths test never runs (finding 4).

1. HIGH wt-prune.sh:372,406: `git cherry` omits merge commits; a merge commit carrying new changes counts as merged and the worktree plus branch are deleted (reproduced).
2. MEDIUM wt-prune.sh:372: cherry patch-ids ignore whitespace; a commit differing only by indentation counts as merged (reproduced).
3. MEDIUM all scripts: exported GIT_DIR/GIT_WORK_TREE override `git -C`; checks run against the main checkout and an ignored secret.db worktree was removed (reproduced).
4. MEDIUM test/wt-prune.sh:381: `--relative-paths` detection greps for text git prints as `--[no-]relative-paths`; native test always skipped, NOTE is false.
5. LOW test/wt-prune.sh:274: mutant replaces an outdated string; part of it is a no-op.
6. LOW wt-prune.sh:413: worktrees containing submodules make `git worktree remove` fail and the run dies (reproduced).
7. LOW test/wt-prune.sh:425-433: only skip-worktree tested, not assume-unchanged.
8. LOW wt-prune.sh:215 and docs: allowlist now matches a build name in any path segment (unrequested change); docs still say first segment or basename.
