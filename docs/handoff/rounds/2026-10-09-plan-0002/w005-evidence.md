# W-005 evidence: scripts/round.sh (2026-10-10 01:45 EDT)

Supervisor checks after Codex rounds 1-3 (thread in w005-codex.log): /bin/bash scripts/test/round.sh 21 PASS, exit 0; /bin/bash scripts/test/run.sh 86 PASS, exit 0; Prettier clean on docs/operations.md; no stray worker processes and no worktrees left after the tests.

Opus reviews: round 1 (w005-review-r1.md) found two blockers (symlink following before rm; round scoping by path prefix) and six should-fix items; round 2 (w005-review-r2.md) found no remaining way for rm to reach outside the round's worktrees (safety 8) and asked for stdin isolation, HUP handling, a KILL fallback and stronger tests, all applied in round 3 and re-verified above.

Acceptance observed in the fixture test: open refuses on leftovers (exit 3) and over budget (exit 2) creating nothing; content worktree without node_modules and pnpm never called; code worktree with pnpm install --frozen-lockfile --offline; normal, failing (exit 7), INT and TERM exits clean up .next and save outputs and status; a SIGKILLed round.sh leaves .next that close removes; a merged (--no-ff) worker leaves no worktree after close (exit 0); a cherry-picked branch and an unmerged branch are kept, named and give exit 4 twice; another round's worktree and its .next survive; a worktree replaced by a symlink is not followed; the fake deploy's .next survives everything; no --force; AYC_CONTENT_CHECK runs through sh -c with the node --import loader form.

Docs: docs/operations.md Worker worktrees section rewritten (integration worktree is the main checkout; merges by --no-ff; close semantics and exit 4; .runs/ and docs/handoff/rounds/<round>/); docs/handoff/rounds/README.md gained the orchestrator checklist.
