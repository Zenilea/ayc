---
format_version: 1
id: PLAN-0003
status: completed
created: 2026-11-19
updated: 2026-12-11
---

# Run AYC on Claude Haiku 5.5 once the Vertex credit is spent

## Goal

The tutor and FRQ grader run on Claude Haiku 5.5 through the Claude API, funded by the owner's recurring $100 monthly credit (ADR-0007). Vertex stays in the code, archived and no longer the default, until the owner has another credit.

Plan-wide constraints:

- The Claude API key comes from the owner and is never committed.
- Vertex remains the default until its credit is spent or the owner says to switch. (Met: the credit window ended about 2026-11-30 and the owner directed the switch on 2026-12-11.)
- Deploys need owner approval.

## Non-goals

- Removing the Vertex provider.
- Moving the app to any other model route.
- Changing the question bank or its verification (PLAN-0001).

## Work items

### W-001 The tutor and FRQ grader can run on Claude Haiku 5.5

Status: done
Depends on: []
Blocked by: []
Decisions: [ADR-0007]
Outcome: An Anthropic provider serves the tutor and the FRQ grader, selectable by configuration.
Acceptance: Unit tests cover the provider, key handling and errors. Typecheck, lint, format and web unit tests pass.
Instructions: []
Steps:
1. [status: done] Add the provider beside apps/web/src/lib/tutor/gemini.ts and wire it into provider selection for the tutor and grader, with tests.
Evidence: apps/web/src/lib/tutor/anthropic.ts and grading/index.ts add it; 23 tests added, web suite 472 passed, typecheck and lint clean. Real API calls untested until W-003.

### W-003 Haiku 5.5 grades FRQs acceptably

Status: done
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0007]
Outcome: The 82-criterion grader eval on Haiku 5.5 is recorded in docs/tutor.md beside the Gemini result.
Acceptance: Exact and within-one agreement are recorded. The exact rate is at least the 85% eval threshold, or the shortfall is reported to the owner as a decision.
Instructions: [EXT-ANTHROPIC-API-KEY clears when the owner provides a Claude API key through the secret request. A key is present in the production env file since 2026-11-26, but running the eval spends Claude API credit, so the owner runs it or approves the run.]
Steps:
1. [status: done] From packages/content run the grader eval with AYC_GRADER_PROVIDER=anthropic and record the result in docs/tutor.md.
Evidence: [2026-12-11: the eval path is exercised without a key (unit tests with an injected fetch, and a local run against a loopback mock of the Messages API through ANTHROPIC_BASE_URL); before the key was used, 2026-12-11 owner-approved run from packages/content with the production key loaded into the process only: exact agreement 81 of 82 (98.8%), within one point 82 of 82 (100%), threshold 85% met. 20 calls, all claude-haiku-5-5, 36,239 input and 9,305 output tokens, about $0.008 at listed Haiku 5.5 rates ($0.10/$0.50 per M, third-party listings) and at most $0.08 at Haiku 4.5 rates; a metering preload capped the run at $1. The first two attempts each stopped at call 1 with HTTP 400 "`temperature` is deprecated for this model" (rejected requests, no tokens reported); the Claude grader request no longer sends temperature, with a regression test. Recorded in docs/tutor.md.]

### W-002 Vertex usage is archived and Haiku is the default

Status: done
Depends on: [W-001, W-003]
Blocked by: []
Decisions: [ADR-0007]
Outcome: Defaults, docs and operations guidance name Haiku 5.5 as the model, and the Vertex credit window's spend and outputs are archived in the repository.
Acceptance: A fresh checkout with only the Claude key configured runs the tutor and grader on Haiku. docs/operations.md and docs/tutor.md describe how to re-enable Vertex. A record of the Vertex spend and the stored outputs is in docs/handoff/rounds.
Instructions: [Start only after the Vertex credit is spent or the owner says to switch.]
Steps:
1. [status: done] Flip the defaults, update the docs and write the Vertex usage archive.
Evidence: [Done 2026-12-11 on branch plan-0003-haiku ahead of W-003, because the owner directed the switch and the credit window had ended. Commits 816aeb08 and c7e97ea2 (defaults, doctor key check, env example, review fixes), e431ea71 and 7c2411dc (docs/tutor.md, docs/operations.md, architecture, security, performance), archive at docs/handoff/rounds/2026-12-11-vertex-usage-archive/README.md. Web unit suite passed; a production build with only ANTHROPIC_API_KEY set and no provider variables ran the tutor and grader on claude-haiku-5-5 against a loopback mock (STATUS.md). Not deployed.]
