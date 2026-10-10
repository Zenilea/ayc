# W-006 evidence: trial round 2026-10-10-trial

Full log: docs/handoff/rounds/2026-10-10-trial/trial-log.md (run-trial.sh, run-sigkill.sh, four worker prompts and outputs in the same folder).

- Before (round.json, 01:31 EDT): real 0.281 GB, shown 3.010 GB, free 92.88 GB. Open exit 0.
- Workers through scripts/round.sh: content-a (Physics 1 1.1 lesson wording), content-b (Psychology 1.1), code-doctor (ayc doctor reports ai.ayc.footprint), each running `codex exec -s workspace-write` inside its worktree; content worktrees had no node_modules, the code worktree got pnpm install from round.sh. All three exited 0 in about 45 s with a commit on their branch and a passing AYC_CONTENT_CHECK or eslint/Prettier run.
- During (guard --report-only at 90 s): no apps/web/.next in any worker worktree; real 0.31 GB; leftovers 3; Result leftovers (exit 3), nothing deleted.
- SIGKILL: the first kill attempt at 90 s hit nothing because the workers had already finished. A fourth content worker (content-c, Biology 1.1) was started and its round.sh was SIGKILLed 25 s in; no content-c.status was written (cleanup skipped as designed) and the worktree stayed behind. The kill script then mistakenly killed its own process group, so the orphaned Codex child ran to completion and committed 72c4ccb5 on its branch.
- Integration: the four branches were merged into main with --no-ff (4f377b20, a819ded8, 2f1b9de1, abf052d8). On main: content check 4 courses, 31 units, 249 topics, 2872 questions; pnpm lint 0; pnpm typecheck 0; pnpm test 0 (449 web, 182 content, 65 db, 49 bridge vitest tests; 86 script PASS); Prettier clean except the pre-existing untracked .claude handoff file.
- Close (01:37 EDT): wt-prune removed all four worktrees and branches; kept 0; close.json real 0.280 GB, shown 3.009 GB, free 92.82 GB. Guard afterwards: leftovers 0, Result ok, total real 0.28 GB. Difference from baseline: 0.00 GB (limit 0.2 GB), within budget.
- Nothing needed later is in /tmp: prompts, outputs and logs are in docs/handoff/rounds/2026-10-10-trial/ and .runs/ (git-ignored logs).
- CI on main: needs the owner's push (pending).

## Second trial, 2026-10-10-trial2 (after the harsh review's fixes, commit b427a908)

Log: docs/handoff/rounds/2026-10-10-trial2/trial2-log.md. One content worker (Physics 1 1.2) started through round.sh; its round.sh was SIGKILLed 20 s in and its Codex process group killed. No status file was written (cleanup skipped as designed) and the worktree stayed with one uncommitted edit; 100 MiB of fake build output was planted in its apps/web/.next. `status` listed the worktree. First `close`: deleted the .next, kept the worktree with reason "uncommitted changes", exit 4. The interrupted edit was discarded by hand (`git checkout -- .`); second `close`: wt-prune removed the clean worktree and branch, kept 0, exit 0. close.json real 0.294 GB against round.json 0.293 GB (difference 0.000 GB, limit 0.2 GB); guard afterwards leftovers 0, Result ok, exit 0. Only the main worktree remains; /tmp holds nothing needed later.
