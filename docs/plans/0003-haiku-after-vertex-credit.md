---
format_version: 1
id: PLAN-0003
status: active
created: 2026-11-19
updated: 2026-11-20
current_item: W-003
---

# Run AYC on Claude Haiku 5.5 once the Vertex credit is spent

## Goal

The tutor and FRQ grader run on Claude Haiku 5.5 through the Claude API, funded by the owner's recurring $100 monthly credit (ADR-0007). Vertex stays in the code, archived and no longer the default, until the owner has another credit.

Plan-wide constraints:

- The Claude API key comes from the owner and is never committed.
- Vertex remains the default until its credit is spent or the owner says to switch.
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

Status: todo
Depends on: [W-001]
Blocked by: [EXT-ANTHROPIC-API-KEY]
Decisions: [ADR-0007]
Outcome: The 82-criterion grader eval on Haiku 5.5 is recorded in docs/tutor.md beside the Gemini result.
Acceptance: Exact and within-one agreement are recorded. The exact rate is at least the 85% eval threshold, or the shortfall is reported to the owner as a decision.
Instructions: [EXT-ANTHROPIC-API-KEY clears when the owner provides a Claude API key through the secret request.]
Steps:
1. [status: todo] From packages/content run the grader eval with AYC_GRADER_PROVIDER=anthropic and record the result in docs/tutor.md.
Evidence: []

### W-002 Vertex usage is archived and Haiku is the default

Status: todo
Depends on: [W-001, W-003]
Blocked by: []
Decisions: [ADR-0007]
Outcome: Defaults, docs and operations guidance name Haiku 5.5 as the model, and the Vertex credit window's spend and outputs are archived in the repository.
Acceptance: A fresh checkout with only the Claude key configured runs the tutor and grader on Haiku. docs/operations.md and docs/tutor.md describe how to re-enable Vertex. A record of the Vertex spend and the stored outputs is in docs/handoff/rounds.
Instructions: [Start only after the Vertex credit is spent or the owner says to switch.]
Steps:
1. [status: todo] Flip the defaults, update the docs and write the Vertex usage archive.
Evidence: []
