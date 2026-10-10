# W-006 harsh Opus review, round 10 (2026-10-10 07:45 EDT, HEAD fa66774c)

Scores /10: safety 9, correctness 7, robustness 7, test coverage 8, readability 7, error handling 8, docs 8, performance 8, overall 8.

Unattended verdict: no path to ayc-deploy or to deleting anything outside the allowlist. Round-9 findings all fixed.

1. MEDIUM wt-prune.sh:282-299: with --untracked-files=all every ignored file is listed individually, so apps/web/node_modules/.bin/next fails the first-segment-or-basename rule; every code worker is kept, close exits 4, open exits 3 (reproduced; the real main checkout has apps/tutor-bridge/dist and three package node_modules). Needs a supervisor decision.
2. LOW test/round.sh:260-272: replace-ref test passes with round.sh's own refusal removed (reproduced).
3. LOW wt-prune.sh:227: for-each-ref through process substitution; a failure reads as "not protected".
4. LOW test/wt-prune.sh: chmod 000 dir restored inline, not in cleanup; mutant failure left a tmp dir behind (reproduced).
5. LOW wt-prune.sh:186: other_folded not local.

Supervisor decision (2026-10-10): a build name is also accepted at segment index 2 when segment 0 is apps or packages (pnpm-workspace.yaml globs).
