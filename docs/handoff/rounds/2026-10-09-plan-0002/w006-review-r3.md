# W-006 harsh Opus review, round 3 (2026-10-10 03:15 EDT, HEAD a464cc16)

Scores /10: safety 6, correctness 7, robustness 7, test coverage 5, readability 8, error handling 7, docs 7, performance 8, overall 6.5.

Round-2 status: unfixed 2 (owner-home lookup never works) and 3 (mutants survive); partial 4, 8, 9, 11; fixed 1, 5, 6, 7, 10, 12, readability.

1. HIGH lib.sh:48 awk `$1 == "NFSHomeDirectory"` never matches; dscl prints `NFSHomeDirectory: /Users/x` (verified with od -c). With HOME overridden and AYC_OWNER_HOME unset the helper prints nothing (verified). AYC_OWNER_HOME replaces instead of unions the real lookup.
2. MEDIUM test/wt-prune.sh:85,149-162, test/round.sh:442-452: worktrees registered under on-disk case, so lsof path equals git path; the mutation check only trips because --under stops matching. Two mutants (raw case-sensitive compare; exact-case lsof match) passed.
3. MEDIUM wt-prune.sh:135-141: `*.log` and `.runs` treated as build output anywhere; handoff logs inside a worktree would be deleted.
4. MEDIUM wt-prune.sh:202-208,294: scoped mode prints and counts `prune ...: directory missing` but never prunes; close returns 4 forever and open 3.
5. LOW test/round.sh: no test for default $HOME/Projects/ayc-deploy protection (mutant removing it passed the round suite).
6. LOW lib.sh:16-35: path_is_inside_identity loops forever on a non-existent relative path; canonicalization untested.
7. LOW round.sh:279: guard failure output discarded; wt-prune failure path untested.
8. LOW wt-prune.sh:232 vs 276: ignored-file and in-use checks run before lsof/status/cherry; repeat before remove.
9. LOW lib.sh:42: AYC_OWNER_HOME="" disables owner protection.
10. LOW docs: "other ignored files" wording inaccurate; list the allowlist.
11. LOW test/round.sh:365-370: INT case times out when the suite runs as a background job (inherited ignored SIGINT).
