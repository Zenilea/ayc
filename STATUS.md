# Status, 2026-12-11

Branch `plan-0003-haiku`, built in the worktree `.worktrees/plan-0003`. Nothing
was deployed, and `main` and the live checkout `~/Projects/ayc-deploy` were not
changed. The launchd service runs from that checkout's `apps/web/.next/standalone`,
so all building and testing happened in the worktree, on ports 8795 to 8799.

## What was built

PLAN-0003, "Run AYC on Claude Haiku 5.5":

- **W-001** (done before this session): the `anthropic` provider for the tutor
  and the FRQ grader.
- **W-002** (done): Haiku 5.5 (`claude-haiku-5-5`) is now the default when
  `AYC_TUTOR_PROVIDER` and `AYC_GRADER_PROVIDER` are unset.
  - Gemini on Vertex is archived but still works with `gemini`. docs/tutor.md
    and docs/operations.md say how to re-enable it.
  - Production without `ANTHROPIC_API_KEY` returns a configuration error.
    Tests, e2e and in-memory runs stay on the mock even when a key is exported.
  - `ayc doctor` reports whether the key is set, never its value.
  - `scripts/ayc.env.example` defaults to `anthropic`.
  - Docs updated: tutor, operations, architecture, security, performance and
    decisions.
  - The Vertex credit window is archived in
    `docs/handoff/rounds/2026-12-11-vertex-usage-archive/README.md`. The
    repository records about $27 of spend.
- **W-003** (not done, needs the owner): the 82-criterion grader eval on Haiku.
  See below.
- **`ANTHROPIC_BASE_URL`** (new): points the Claude provider at a loopback
  stand-in, so the Haiku path can be tested end to end without a key or spend.
  Any host other than `api.anthropic.com` or loopback is refused, so the key
  cannot leak to another host.
- **CI failure fixed**: `apps/web/e2e/nav.spec.ts:49`, "Today shows the study
  dashboard and shared footer".
  - Cause: the Today plan uses the server's real date. On a course's mock exam
    day the mock fills the 90-minute daily budget and the day's topics move
    on. CI run 45541668916 ran on 2026-11-25, a Physics 1 mock day, so the
    Psychology topic link the test expected was missing.
  - Fix: the test now checks that the plan's links are topic or mock exam
    links, and expects the Psychology topic only on days without a mock.

## How it was verified

| Check                                                                                                                                      | Result                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`, `lint`, `typecheck`, `content:check`, `check-visual-patterns.py`                                                      | pass                                                                                                                                                                                                                                        |
| `pnpm test` (all packages and the script suite)                                                                                            | pass: web 478, content 182, db 65, bridge 49                                                                                                                                                                                                |
| `pnpm build` (production standalone, in the worktree)                                                                                      | pass                                                                                                                                                                                                                                        |
| `pnpm e2e`, the full suite (dev, mobile and tailscale projects)                                                                            | 97 of 97 in one run with `--workers=2`                                                                                                                                                                                                      |
| Nav test with the server clock faked to 2026-11-20, 2026-11-25 and 2027-02-01 (all mock days)                                              | old test fails on 2026-11-25 (0 links, expected 1); new test passes on all three and on today's date                                                                                                                                        |
| Production build, only `ANTHROPIC_API_KEY` set (a fake key), no provider variables, fresh temp data dir, mock Claude API on 127.0.0.1:8799 | `/api/tutor/chat` reports `anthropic`. Through the UI, an FRQ answer was graded (1 of 3 points, per-criterion feedback shown) and a tutor reply streamed in. The mock logged two calls, both with model `claude-haiku-5-5` and a key header |
| The same production build with no key                                                                                                      | `/api/tutor/chat` returns 503 "The tutor is configured for Claude, but ANTHROPIC_API_KEY is missing."                                                                                                                                       |

The full e2e suite covers every feature in the README:

- lessons and worked examples
- shuffled and repeated practice
- unit tests and challenges
- full, half and Calculus BC mock exams with timers and reports
- flashcards
- the review hub and mistake notebook
- insights and progress
- the study plan
- search
- the tutor dock and page
- FRQ grading
- curation
- identity and security
- accessibility

At the default 4 workers, two full runs each had 3 dev-server hydration
timeouts on cold pages. These were different tests each time, and all passed
on re-run, so they come from load on the machine, not from this change. The
first of those runs also overlapped a second build that deleted
`packages/db/dist` mid-run. The suite was green in one run at 2 workers.

The production-mode check used a throwaway Playwright spec and a mock server
outside the repository: `/tmp/ayc-mock-claude/server.mjs`, `haiku.spec.ts` and
`verify.config.ts`. These are not committed.

## Who did what

- **Claude Opus 5.5 (lead)**:
  - planning and integration
  - the nav e2e diagnosis and fix
  - the review fixes and `ANTHROPIC_BASE_URL`
  - all verification
  - plan, CHANGELOG and this file
- **Claude Sonnet 5.5**: W-002 code and tests (816aeb08). This was moved from
  Codex; see below.
- **Gemini 4 Hydrogen (antigravity)**:
  - W-002 docs and the Vertex archive (e431ea71, 7c2411dc)
  - an independent review of the commits. It found the grader using Claude in
    test runs when a key was exported, untrimmed provider values, and stale
    architecture and security docs. All were fixed.
- **OpenCode (MiMo V2.6 Flash, free)**: a read-only sweep for docs that still
  called Gemini the default. It found 10, all fixed.
- **Codex**: could not run. The worker stopped at once because
  `~/.local/bin/codex-code-mode-host` is missing, so its tasks went to Claude.

## Needs the owner

1. **W-003 grader eval on Haiku.** It needs real Claude API calls, which spend
   credit, so it was not run.
   - A key has been in `~/.config/ayc/ayc.env` since 2026-11-26. I checked only
     that it is set; I did not read the value.
   - To run it, from `packages/content`:
     `AYC_GRADER_PROVIDER=anthropic node --import tsx ../../apps/web/scripts/grader-eval.ts`
   - Then record exact and within-one agreement in docs/tutor.md (the Haiku row
     says pending). If exact agreement is below 85%, that is a decision for
     you.
2. **Review, merge and deploy.**
   - The branch is ready to merge after your review.
   - The production env file already sets `AYC_TUTOR_PROVIDER=anthropic` and
     `AYC_GRADER_PROVIDER=anthropic`, so deploying should not change
     production's provider. Run `ayc doctor` after deploying.
3. **Total Vertex spend.** The repository records about $27. The Google Cloud
   billing console has the real total for the credit window. The archive
   README notes that you need to confirm it.
4. **Push the branch.** `git push` failed: the `gh` token for the Zenilea account
   is invalid and git has no other GitHub credentials. The 8 commits are on the
   local branch `plan-0003-haiku`. After `gh auth login`, run
   `git push -u origin plan-0003-haiku`. The nightly doc-sync job's push of
   `main` will fail the same way until then.
5. **Codex CLI.** `codex-code-mode-host` is missing on the Mac mini.
6. **Housekeeping.**
   - The worktree `.worktrees/plan-0003` is listed in this checkout's
     `.git/info/exclude`, so it does not show as untracked. Remove it with
     `git worktree remove .worktrees/plan-0003` after merging.
   - Until then, the daily footprint guard may report it as a leftover
     worktree.
   - Playwright's Chromium was installed into
     `~/Library/Caches/ms-playwright` to run e2e.
