# W-006 harsh Opus review, round 11 (2026-10-10 08:20 EDT, HEAD f2d622bb)

Scores /10: safety 9, correctness 9, robustness 9, test coverage 9, readability 9, error handling 9, docs 9, performance 9, overall 9. Bar met.

Round-10 status: all five fixed; mutants for rule (b), any-segment, round.sh replace-ref refusal killed; for-each-ref shim keeps the worktree.

New (all LOW):
1. test/wt-prune.sh: no test pins the apps/packages condition of rule (b); mutant `parts[2] in build_names` for any path survives.
2. wt-prune.sh:213: ref-enumeration failure reports `protected branch <name>`; should be `could not list branches`.
3. docs/operations.md:83-84: wording about the first-segment rule and untracked paths.
4. wt-prune.sh:495: OTHER_IGNORED_COUNT holds the build count; FIND_STATUS reused.
