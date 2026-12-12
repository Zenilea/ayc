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
- **W-003** (done 2026-12-11, owner-approved spend): the 82-criterion grader
  eval on Haiku 5.5 scored 81 of 82 exactly (98.8%, threshold 85%) and 82 of 82
  within one point. See "W-003 grader eval" below. PLAN-0003 is now complete
  and `PROJECT_INDEX.md` has no active plan.
- **Grader fix found by the eval**: the Claude grader request sent
  `temperature: 0`, which Claude Haiku 5.5 rejects with HTTP 400
  ("`temperature` is deprecated for this model"). Every Haiku FRQ grade failed.
  The request no longer sends it, and a unit test checks that.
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
| `pnpm test` (all packages and the script suite)                                                                                            | pass: web 485, content 182, db 65, bridge 49                                                                                                                                                                                                |
| `pnpm build` (production standalone, in the worktree)                                                                                      | pass                                                                                                                                                                                                                                        |
| `pnpm e2e`, the full suite (dev, mobile and tailscale projects)                                                                            | 97 of 97 in one run with `--workers=2` (after the review fixes too)                                                                                                                                                                         |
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

## W-003 grader eval (2026-12-11)

The owner approved the spend. The eval ran from `packages/content` in this
worktree:
`AYC_GRADER_PROVIDER=anthropic AYC_ANTHROPIC_MODEL=claude-haiku-5-5 node --import tsx ../../apps/web/scripts/grader-eval.ts`

- **Key handling.** The key from `~/.config/ayc/ayc.env` was sourced in a
  subshell and passed to that one process with `env -i`. No other production
  setting (such as `AYC_DATA_DIR`) was passed. The key was never printed,
  logged or written anywhere.
- **Cost guard.** A metering preload outside the repository
  (`/tmp/ayc-eval-meter/meter.mjs`) refused any model other than
  `claude-haiku-5-5`. It logged token usage per call and would have stopped
  the run at $1, priced conservatively at Haiku 4.5 rates. PLAN-0003 sets no
  dollar ceiling for the eval; its only figure is the $100 monthly credit.
- **Sample.** The plan's own golden set: 20 responses, 82 rubric criteria, one
  call per response.

| Item                      | Result                                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact criterion agreement | 81 of 82 (98.8%); the threshold is 85%                                                                                                                                                                                          |
| Within one point          | 82 of 82 (100%)                                                                                                                                                                                                                 |
| Calls                     | 20, all HTTP 200, all `claude-haiku-5-5`                                                                                                                                                                                        |
| Tokens                    | 36,239 input, 9,305 output (largest prompt 2,058 tokens)                                                                                                                                                                        |
| Cost                      | about $0.008 at listed Haiku 5.5 rates ($0.10 / $0.50 per million tokens, from third-party listings); at most $0.08 at Haiku 4.5 rates                                                                                          |
| Failed attempts           | 2 attempts each stopped at call 1 with HTTP 400 `invalid_request_error` "`temperature` is deprecated for this model". No tokens were reported, and Anthropic does not bill rejected requests. This led to the grader fix above. |

The eval script does not say which criterion missed, so the one exact miss is
not identified. The Gemini result from 2026-11-19 was 82 of 82.

## Independent review fixes (2026-12-11)

An independent multi-model review (report on the owner's MacBook, not on this
mini) raised five items. All five are fixed and committed locally:

1. **S1: thinking blocks dropped between tool rounds** (b5486acf). The Claude
   tutor now keeps the thinking blocks (with their signatures), redacted
   thinking and text blocks streamed before a tool call. It replays them,
   unmodified and in order, before that `tool_use` in the next round.
   - A test drives the real tutor loop against a mock Messages API that
     answers 400 when the signed thinking block is missing. With the replay
     disabled, that test fails.
   - Live proof: one owner-approved tutor turn on `claude-haiku-5-5`, metered
     with a $0.25 hard stop. It called `get_topic` and answered correctly in
     the second round. 2 calls, both HTTP 200, 3,737 input and 103 output
     tokens: about $0.0004 at listed Haiku 5.5 rates and at most $0.004 at
     Haiku 4.5 rates.
   - Caveat: Haiku 5.5 returned no thinking block on this request. The live
     turn proves the tool round-trip, but the thinking replay itself is proven
     only against the mock.
2. **Redirects from `ANTHROPIC_BASE_URL`** (b5486acf). Both Claude requests set
   `redirect: 'error'`. A test with two real loopback servers (a 307
   redirector and a target) checks that the target never receives the key or
   the body, for the tutor and for the grader.
3. **Tests calling the paid API when a provider is exported** (83026291).
   - vitest forces the mock tutor and grader and clears model keys and
     projects.
   - A vitest setup file makes any fetch to anthropic.com, googleapis.com or
     openai.com fail.
   - Playwright clears the same variables for both web servers and pins the
     dev server to the mock.
   - All web tests passed with `AYC_TUTOR_PROVIDER=anthropic`,
     `AYC_GRADER_PROVIDER=anthropic` and a fake key exported.
4. **Archived Vertex scripts** (660cdad3).
   - `blind-solve.ts` and `frq-check.ts` refuse to run without
     `--allow-vertex-spend`. Both refusals were checked.
   - `frq-check` charges the budget guard for the solve as soon as it returns,
     so a grading failure no longer hides Vertex spend.
   - Failed spend is saved to `failed-spend.jsonl` and counted again on
     resume. Unit tests cover all of this.
5. **`ayc doctor` and old env files** (33d51c6f). A WARN row, not a failure,
   names `AYC_TUTOR_PROVIDER` and/or `AYC_GRADER_PROVIDER` when either is still
   `gemini`. The doctor script test covers both, one, and neither.

The review's NITs were not taken: only the five-item summary reached this
machine, not the report itself.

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

1. **Review, merge and deploy, soon.**
   - Live FRQ grading is very likely failing now. The deployed code (`main` at
     5bcfda63) still sends `temperature`, and the production env file selects
     `anthropic` for the grader, so every grade should get the same HTTP 400
     the eval got. This is inferred from the code and the API's reply; I did not
     touch the live service to confirm it.
   - Deploying this branch fixes it.
   - The branch is ready to merge after your review.
   - The production env file already sets `AYC_TUTOR_PROVIDER=anthropic` and
     `AYC_GRADER_PROVIDER=anthropic`, so deploying should not change
     production's provider. Run `ayc doctor` after deploying.
2. **Total Vertex spend.** The repository records about $27. The Google Cloud
   billing console has the real total for the credit window. The archive
   README notes that you need to confirm it.
3. **Push and pull request.** The GitHub login on the mini was fixed on
   2026-12-11. The branch is held locally until the independent review of this
   work clears it. Then push `plan-0003-haiku` (never `main`) and open a pull
   request into `main`.
4. **Codex CLI.** `codex-code-mode-host` is missing on the Mac mini.
5. **Housekeeping.**
   - The worktree `.worktrees/plan-0003` is listed in this checkout's
     `.git/info/exclude`, so it does not show as untracked. Remove it with
     `git worktree remove .worktrees/plan-0003` after merging.
   - Until then, the daily footprint guard may report it as a leftover
     worktree.
   - Playwright's Chromium was installed into
     `~/Library/Caches/ms-playwright` to run e2e.
