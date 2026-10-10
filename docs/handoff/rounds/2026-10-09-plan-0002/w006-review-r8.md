# W-006 harsh Opus review, round 8 (2026-10-10 06:25 EDT, HEAD 06f9401e)

Scores /10: safety 6, correctness 7, robustness 7, test coverage 7, readability 8, error handling 8, docs 8, performance 9, overall 6.

Round-7 status: 1, 2 (ignored dirs only), 5, 8, 9 fixed; 3, 4, 6, 7 moot after the ancestry-only decision.

N1. HIGH wt-prune.sh:203-244: nested repositories are only sought under ignored paths; a `.git` inside a tracked directory is invisible to status and was deleted (reproduced).
N2. MEDIUM wt-prune.sh:459: branch-delete guard compares with the literal `$BASE`; with main on `feature` and a worktree on `main`, `--base HEAD` deleted refs/heads/main (reproduced).
N3. MEDIUM wt-prune.sh:119,280, round.sh:521: ancestry check honours replace refs and ambiguous names; a planted refs/replace made unmerged work look merged (reproduced); a tag named `main` wins over the branch.
N4. MEDIUM wt-prune.sh:406,439: unborn or dangling HEAD makes the whole run die with no summary (reproduced).
N5. LOW tests: `is_merged` die-on->1 mutant and `if False` on the walk's .git check both survive.
N6. LOW: window between last recheck and remove; document.
N7. LOW docs: "every other ignored or untracked path keeps the worktree" overclaims until N1; usage text at wt-prune.sh:59 still says "present in the base ref".
